import { withSnapshotMediaLease } from './snapshotService';

type VideoTrimExport = {
  source: File;
  start: number;
  end: number;
  signal: AbortSignal;
};

async function createTrimTarget({ BufferTarget, StreamTarget }: typeof import('mediabunny')) {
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
  const dispose = () => directory.removeEntry(name).catch(() => {});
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

export async function exportTrimmedVideo({ source, start, end, signal }: VideoTrimExport): Promise<File> {
  signal.throwIfAborted();
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= end) {
    throw new RangeError('Invalid video trim range.');
  }

  return withSnapshotMediaLease(source, async () => {
    const media = await import('mediabunny');
    const {
      BlobSource, Conversion, CustomSource, Input, MATROSKA, MP4, MPEG_TS, Mp4OutputFormat, Output, QTFF, WEBM, WebMOutputFormat,
    } = media;
    signal.throwIfAborted();
    const input = new Input({
      formats: [MP4, QTFF, WEBM, MATROSKA, MPEG_TS],
      source: new CustomSource({
        getSize: () => source.size,
        read: async (from, to) => {
          signal.throwIfAborted();
          return new Uint8Array(await source.slice(from, to).arrayBuffer());
        },
      }),
    });

    try {
      const videoTracks = await input.getVideoTracks();
      const hasVideo = (await Promise.all(videoTracks.map(async track => {
        const first = await track.getFirstTimestampOrNull();
        return first !== null && first < end && start < await track.computeDuration();
      }))).some(Boolean);
      if (!hasVideo) {
        throw new Error('The selected range has no video.');
      }

      const preserveAlpha = (await Promise.all(videoTracks.map(track => track.canBeTransparent()))).some(Boolean);
      const formats = preserveAlpha ? [new WebMOutputFormat()] : [new Mp4OutputFormat({ fastStart: false }), new WebMOutputFormat()];
      let encodingError: unknown;
      for (const format of formats) {
        signal.throwIfAborted();
        const destination = await createTrimTarget(media);
        const output = new Output({ format, target: destination.target });
        try {
          const isMp4 = format instanceof Mp4OutputFormat;
          const conversion = await Conversion.init({
            input,
            output,
            trim: { start, end },
            copy: false,
            video: isMp4 ? { codec: 'avc' } : preserveAlpha ? { codec: 'vp9', alpha: 'keep' } : undefined,
            audio: isMp4 ? { codec: 'aac' } : undefined,
            showWarnings: false,
          });
          let cancellation: Promise<void> | undefined;
          const cancel = () => { cancellation = conversion.cancel().catch(() => {}); };
          signal.addEventListener('abort', cancel, { once: true });
          try {
            signal.throwIfAborted();
            if (!conversion.isValid || conversion.discardedTracks.length) continue;
            await conversion.execute();
            signal.throwIfAborted();
          } finally {
            signal.removeEventListener('abort', cancel);
            if (conversion.state === 'idle' || conversion.state === 'executing') cancel();
            await cancellation;
          }

          const blob = await destination.read();
          signal.throwIfAborted();
          const trimmed = new Input({ formats: [MP4, WEBM], source: new BlobSource(blob) });
          try {
            const tracks = await trimmed.getVideoTracks();
            if (!(await Promise.all(tracks.map(track => track.getFirstTimestampOrNull()))).some(time => time !== null)) {
              throw new Error('The trimmed video was empty.');
            }
          } finally {
            trimmed.dispose();
          }
          const stem = source.name.replace(/\.[^.]+$/, '') || 'video';
          return new File([blob], `${stem}-trimmed${format.fileExtension}`, { type: format.mimeType });
        } catch (error) {
          signal.throwIfAborted();
          encodingError = error;
        } finally {
          if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel();
          await destination.dispose();
        }
      }

      throw new Error('The local video encoder could not preserve all tracks.', { cause: encodingError });
    } finally {
      input.dispose();
    }
  });
}
