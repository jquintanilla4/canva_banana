import type { ConversionOptions, Input, InputTrack, OutputFormat } from 'mediabunny';
import { getVideoTrimTempLockName, retainBrowserTempLock } from './browserSnapshotWorkingSource';
import { withSnapshotMediaLease } from './snapshotService';

type MediaBunny = typeof import('mediabunny');
type ClipOutput = 'video' | 'audio';

type MediaClipExport = {
  source: File;
  start?: number;
  end?: number;
  output: ClipOutput;
  signal: AbortSignal;
  onProgress?: (progress: number) => void;
};

type ClipTarget = { format: OutputFormat } & Pick<ConversionOptions, 'video' | 'audio'>;

export type MediaClipProblem = 'no_audio' | 'empty_range' | 'encoder_failed';

export class MediaClipError extends Error {
  readonly code: MediaClipProblem;

  constructor(code: MediaClipProblem, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MediaClipError';
    this.code = code;
  }
}

const MAX_WAVE_BYTES = 4_000_000_000;
const BYTES_PER_SAMPLE = 2;

async function createTrimTarget({ BufferTarget, StreamTarget }: MediaBunny) {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  const directory = await storage?.getDirectory?.().catch(() => undefined);
  if (!directory) {
    const target = new BufferTarget();
    return {
      target,
      read: async (): Promise<Blob> => new Blob(target.buffer ? [target.buffer] : []),
      dispose: async () => {},
    };
  }

  const name = `video-trim-${crypto.randomUUID()}.tmp`;
  const releaseLock = await retainBrowserTempLock(getVideoTrimTempLockName(name));
  const dispose = async () => {
    try {
      await directory.removeEntry(name).catch(() => {});
    } finally {
      await releaseLock().catch(() => {});
    }
  };
  try {
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    return {
      target: new StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 }),
      read: async (): Promise<Blob> => new Response((await handle.getFile()).stream()).blob(),
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

const coversRange = async (track: InputTrack, start: number, end: number): Promise<boolean> => {
  const first = await track.getFirstTimestampOrNull();
  return first !== null && first < end && start < await track.computeDuration();
};

const listVideoTargets = async (input: Input, { start, end }: { start: number; end: number }, { Mp4OutputFormat, WebMOutputFormat }: MediaBunny): Promise<ClipTarget[]> => {
  const tracks = await input.getVideoTracks();
  const hasVideo = (await Promise.all(tracks.map(track => coversRange(track, start, end)))).some(Boolean);
  if (!hasVideo) throw new MediaClipError('empty_range', 'The selected range has no video.');
  const preserveAlpha = (await Promise.all(tracks.map(track => track.canBeTransparent()))).some(Boolean);
  if (preserveAlpha) return [{ format: new WebMOutputFormat(), video: { codec: 'vp9', alpha: 'keep' } }];
  return [
    { format: new Mp4OutputFormat({ fastStart: false }), video: { codec: 'avc' }, audio: { codec: 'aac' } },
    { format: new WebMOutputFormat() },
  ];
};

const listAudioTargets = async (input: Input, { start, end }: { start: number; end: number }, { WavOutputFormat }: MediaBunny): Promise<ClipTarget[]> => {
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new MediaClipError('no_audio', 'This file has no audio.');
  if (!await coversRange(track, start, end)) throw new MediaClipError('empty_range', 'The selected range has no audio.');
  const seconds = Math.min(end, await track.computeDuration()) - start;
  const bytes = seconds * await track.getSampleRate() * await track.getNumberOfChannels() * BYTES_PER_SAMPLE;
  return [{
    format: new WavOutputFormat({ large: bytes > MAX_WAVE_BYTES }),
    video: { discard: true },
    audio: candidate => (candidate.id === track.id ? { codec: 'pcm-s16' } : { discard: true }),
  }];
};

const hasMedia = async (input: Input, output: ClipOutput): Promise<boolean> => {
  const tracks = await (output === 'audio' ? input.getAudioTracks() : input.getVideoTracks());
  return (await Promise.all(tracks.map(track => track.getFirstTimestampOrNull()))).some(time => time !== null);
};

const getOutputSuffix = ({ output, start, end }: Pick<MediaClipExport, 'output' | 'start' | 'end'>): string => (
  output === 'audio' && start === undefined && end === undefined ? '-audio' : '-trimmed'
);

export async function exportMediaClip({ source, start, end, output: wanted, signal, onProgress }: MediaClipExport): Promise<File> {
  signal.throwIfAborted();
  const range = { start: start ?? 0, end: end ?? Infinity };
  if (!Number.isFinite(range.start) || (end !== undefined && !Number.isFinite(end)) || range.start < 0 || range.start >= range.end) {
    throw new RangeError('Invalid video trim range.');
  }

  return withSnapshotMediaLease(source, async () => {
    const media = await import('mediabunny');
    const { ALL_FORMATS, BlobSource, Conversion, CustomSource, Input, MATROSKA, MP4, MPEG_TS, Output, QTFF, WAVE, WEBM } = media;
    signal.throwIfAborted();
    const input = new Input({
      formats: wanted === 'audio' ? ALL_FORMATS : [MP4, QTFF, WEBM, MATROSKA, MPEG_TS],
      source: new CustomSource({
        getSize: () => source.size,
        read: async (from, to) => {
          signal.throwIfAborted();
          return new Uint8Array(await source.slice(from, to).arrayBuffer());
        },
      }),
    });

    try {
      const targets = await (wanted === 'audio' ? listAudioTargets : listVideoTargets)(input, range, media);
      let encodingError: unknown;
      for (const { format, video, audio } of targets) {
        signal.throwIfAborted();
        const destination = await createTrimTarget(media);
        const output = new Output({ format, target: destination.target });
        try {
          const conversion = await Conversion.init({
            input,
            output,
            trim: { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) },
            copy: false,
            video,
            audio,
            showWarnings: false,
          });
          let cancellation: Promise<void> | undefined;
          const cancel = () => { cancellation = conversion.cancel().catch(() => {}); };
          signal.addEventListener('abort', cancel, { once: true });
          try {
            signal.throwIfAborted();
            if (!conversion.isValid || conversion.discardedTracks.some(({ reason }) => reason !== 'discarded_by_user')) continue;
            if (onProgress) {
              conversion.onProgress = progress => {
                if (!signal.aborted) onProgress(progress);
              };
            }
            await conversion.execute();
            signal.throwIfAborted();
          } finally {
            signal.removeEventListener('abort', cancel);
            if (conversion.state === 'idle' || conversion.state === 'executing') cancel();
            await cancellation;
          }

          const blob = await destination.read();
          signal.throwIfAborted();
          const trimmed = new Input({ formats: wanted === 'audio' ? [WAVE] : [MP4, WEBM], source: new BlobSource(blob) });
          try {
            if (!await hasMedia(trimmed, wanted)) throw new Error(`The trimmed ${wanted} was empty.`);
          } finally {
            trimmed.dispose();
          }
          const stem = source.name.replace(/\.[^.]+$/, '') || wanted;
          return new File([blob], `${stem}${getOutputSuffix({ output: wanted, start, end })}${format.fileExtension}`, { type: format.mimeType });
        } catch (error) {
          signal.throwIfAborted();
          encodingError = error;
        } finally {
          if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel();
          await destination.dispose();
        }
      }

      throw new MediaClipError('encoder_failed', `The local ${wanted} encoder could not preserve all tracks.`, { cause: encodingError });
    } finally {
      input.dispose();
    }
  });
}

export const exportTrimmedVideo = (clip: { source: File; start: number; end: number; signal: AbortSignal }): Promise<File> => (
  exportMediaClip({ ...clip, output: 'video' })
);
