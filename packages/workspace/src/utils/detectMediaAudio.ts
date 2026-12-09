import { ensureRealSnapshotFile } from '../services/snapshotService';

export const MAX_AUDIO_PROBE_BYTES = 150 * 1024 * 1024;

export type AudioDecoder = (data: ArrayBuffer) => Promise<{ numberOfChannels: number; length: number }>;

const decodeWithAudioContext: AudioDecoder = async data => {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(data);
  } finally {
    void context.close();
  }
};

export const detectMediaAudio = async (file: File, decode: AudioDecoder = decodeWithAudioContext): Promise<boolean> => {
  try {
    const realFile = await ensureRealSnapshotFile(file);
    if (realFile.size === 0 || realFile.size > MAX_AUDIO_PROBE_BYTES) return false;
    const decoded = await decode(await realFile.arrayBuffer());
    return decoded.numberOfChannels > 0 && decoded.length > 0;
  } catch {
    return false;
  }
};
