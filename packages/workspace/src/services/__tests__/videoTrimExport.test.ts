import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import type { ConversionOptions } from 'mediabunny';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportMediaClip, exportTrimmedVideo } from '../videoTrimExport';

const RATE = 8000;

const writeWave = (seconds: number, channels = 2): ArrayBuffer => {
  const samples = seconds * RATE;
  const bytes = samples * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const writeText = (offset: number, text: string) => [...text].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  writeText(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, bytes, true);
  for (let frame = 0; frame < samples; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) view.setInt16(44 + (frame * channels + channel) * 2, frame, true);
  }
  return view.buffer;
};

const readWave = async (file: File) => {
  const view = new DataView(await file.arrayBuffer());
  const readText = (offset: number) => String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
  let offset = 12;
  while (readText(offset) !== 'data') offset += 8 + view.getUint32(offset + 4, true);
  const bytes = view.getUint32(offset + 4, true);
  const channels = view.getUint16(22, true);
  return { seconds: bytes / (RATE * channels * 2), channels, firstSample: view.getInt16(offset + 8, true) };
};

const writeVideo = async ({ sounds = [], name = 'clip.mkv' }: { sounds?: number[]; name?: string } = {}): Promise<File> => {
  const { BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, MkvOutputFormat, Output } = await import('mediabunny');
  const target = new BufferTarget();
  const output = new Output({ format: new MkvOutputFormat(), target });
  const video = new EncodedVideoPacketSource('vp8');
  output.addVideoTrack(video);
  const tracks = sounds.map(value => {
    const track = new EncodedAudioPacketSource('pcm-s16');
    output.addAudioTrack(track);
    return { track, value };
  });
  await output.start();
  await video.add(new EncodedPacket(new Uint8Array(16), 'key', 0, 2), { decoderConfig: { codec: 'vp8', codedWidth: 16, codedHeight: 16 } });
  for (const { track, value } of tracks) {
    const samples = new Int16Array(RATE * 2).fill(value);
    await track.add(new EncodedPacket(new Uint8Array(samples.buffer), 'key', 0, 2), { decoderConfig: { codec: 'pcm-s16', numberOfChannels: 1, sampleRate: RATE } });
  }
  await output.finalize();
  return new File([target.buffer ?? new ArrayBuffer(0)], name, { type: 'video/x-matroska' });
};

const spyOnConversion = async (finish: (conversion: { options: ConversionOptions; state: string }) => Promise<void> = async () => undefined) => {
  const requests: ConversionOptions[] = [];
  const cancel = vi.fn(async () => undefined);
  const actual = await vi.importActual<typeof import('mediabunny')>('mediabunny');
  vi.doMock('mediabunny', () => ({
    ...actual,
    Conversion: {
      init: async (options: ConversionOptions) => {
        requests.push(options);
        const conversion = { options, state: 'idle', isValid: true, discardedTracks: [], cancel, execute: () => finish(conversion) };
        return conversion;
      },
    },
  }));
  vi.resetModules();
  const trim = await import('../videoTrimExport');
  return { ...trim, requests, cancel };
};

const signal = () => new AbortController().signal;
const wave = (seconds: number) => new File([writeWave(seconds)], 'song.v2.wav', { type: 'audio/wav' });

beforeEach(() => {
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('File', NodeFile);
});
afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('mediabunny'); vi.resetModules(); });

describe('cutting a real audio file', () => {
  it('gives a WAV with exactly the chosen part', async () => {
    const cut = await exportMediaClip({ source: wave(3), start: 1, end: 2.5, output: 'audio', signal: signal() });
    expect(cut).toMatchObject({ name: 'song.v2-trimmed.wav', type: 'audio/wav' });
    expect(await readWave(cut)).toEqual({ seconds: 1.5, channels: 2, firstSample: RATE });
  });

  it('runs to the end without an end, and gives the whole sound without a range', async () => {
    expect(await readWave(await exportMediaClip({ source: wave(2), start: 1.5, output: 'audio', signal: signal() }))).toMatchObject({ seconds: 0.5 });
    const whole = await exportMediaClip({ source: wave(2), output: 'audio', signal: signal() });
    expect(whole.name).toBe('song.v2-audio.wav');
    expect(await readWave(whole)).toMatchObject({ seconds: 2, firstSample: 0 });
  });

  it('says when the range holds nothing', async () => {
    await expect(exportMediaClip({ source: wave(1), start: 5, output: 'audio', signal: signal() })).rejects.toMatchObject({ name: 'MediaClipError', code: 'empty_range' });
    await expect(exportMediaClip({ source: wave(1), start: 2, end: 1, output: 'audio', signal: signal() })).rejects.toBeInstanceOf(RangeError);
  });

  it('never starts for a run that was stopped', async () => {
    await expect(exportMediaClip({ source: wave(1), output: 'audio', signal: AbortSignal.abort(new Error('Stopped')) })).rejects.toThrow('Stopped');
  });
});

describe('taking the sound out of a real video', () => {
  it('drops the picture and gives a WAV of the main sound track', async () => {
    const sound = await exportMediaClip({ source: await writeVideo({ sounds: [1200, 77] }), output: 'audio', signal: signal() });
    expect(sound).toMatchObject({ name: 'clip-audio.wav', type: 'audio/wav' });
    expect(await readWave(sound)).toEqual({ seconds: 2, channels: 1, firstSample: 1200 });
  });

  it('says when the video has no sound', async () => {
    await expect(exportMediaClip({ source: await writeVideo(), output: 'audio', signal: signal() })).rejects.toMatchObject({ code: 'no_audio' });
  });
});

describe('cutting a video', () => {
  it('still refuses a range or a file without video in the same words', async () => {
    await expect(exportTrimmedVideo({ source: await writeVideo(), start: 5, end: 6, signal: signal() })).rejects.toThrow('The selected range has no video.');
  });

  it('still asks for MP4 first, then WebM, with the same choices, and reports both failing', async () => {
    const { exportTrimmedVideo: trim, requests } = await spyOnConversion(async () => { throw new Error('No encoder'); });
    await expect(trim({ source: await writeVideo({ sounds: [1] }), start: 0.5, end: 1, signal: signal() })).rejects.toMatchObject({
      code: 'encoder_failed', message: 'The local video encoder could not preserve all tracks.',
    });
    expect(requests.map(({ video, audio, trim: range, copy, output }) => ({ video, audio, range, copy, extension: output.format.fileExtension }))).toEqual([
      { video: { codec: 'avc' }, audio: { codec: 'aac' }, range: { start: 0.5, end: 1 }, copy: false, extension: '.mp4' },
      { video: undefined, audio: undefined, range: { start: 0.5, end: 1 }, copy: false, extension: '.webm' },
    ]);
  });

  it('stops the encoder when the run is stopped', async () => {
    const controller = new AbortController();
    const { exportMediaClip: exportClip, cancel } = await spyOnConversion(async () => { controller.abort(new Error('Stopped')); });
    await expect(exportClip({ source: await writeVideo(), start: 0, output: 'video', signal: controller.signal })).rejects.toThrow('Stopped');
    expect(cancel).toHaveBeenCalled();
  });

  it('holds an exclusive Web Lock for an OPFS trim temp file and releases it on dispose', async () => {
    const heldLocks = new Set<string>();
    const requestedLocks: string[] = [];
    const removeEntry = vi.fn(async () => {});
    const chunks: Uint8Array[] = [];
    const writable = new WritableStream({
      write(chunk: { data?: Uint8Array } | Uint8Array) {
        const bytes = chunk instanceof Uint8Array ? chunk : chunk.data;
        if (bytes) chunks.push(new Uint8Array(bytes));
      },
    });
    const directory = {
      getFileHandle: vi.fn(async () => ({
        createWritable: vi.fn(async () => writable),
        getFile: vi.fn(async () => new NodeFile(chunks, 'trim.tmp')),
      })),
      removeEntry,
    };
    const originalStorage = navigator.storage;
    const originalLocks = (navigator as Navigator & { locks?: unknown }).locks;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { getDirectory: vi.fn(async () => directory) },
    });
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: vi.fn(async (name: string, _options: unknown, callback: (lock: { name: string }) => Promise<unknown>) => {
          requestedLocks.push(name);
          heldLocks.add(name);
          try {
            return await callback({ name });
          } finally {
            heldLocks.delete(name);
          }
        }),
      },
    });
    try {
      const cut = await exportMediaClip({ source: wave(2), start: 0.5, end: 1.5, output: 'audio', signal: signal() });
      expect(cut.name).toBe('song.v2-trimmed.wav');
      expect(requestedLocks).toHaveLength(1);
      expect(requestedLocks[0]).toMatch(/^canva-banana:video-trim-temp:video-trim-[0-9a-f-]+\.tmp$/i);
      expect(heldLocks.size).toBe(0);
      expect(removeEntry).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(navigator, 'storage', { configurable: true, value: originalStorage });
      if (originalLocks === undefined) Reflect.deleteProperty(navigator, 'locks');
      else Object.defineProperty(navigator, 'locks', { configurable: true, value: originalLocks });
    }
  });
});
