import { describe, expect, it } from 'vitest';
import { HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID } from '../happyWanConfig';
import { restoreSnapshotFromFile } from '../snapshotService';

describe('HappyWan picker snapshot migration', () => {
  it('restores legacy Qianwen selections in the main picker', async () => {
    const settings = { action: 'extend', resolution: '480p', aspectRatio: '9:16', duration: 7, audio: false };
    const happyWan = { ...settings, provider: 'qianwen' };
    const state = {
      images: [], notes: [], paths: [],
      meta: { falModelId: HAPPY_WAN_VIDEO_MODEL_ID, falModelMode: 'video', happyWan },
    };
    const json = JSON.stringify({ version: 1, createdAt: new Date(0).toISOString(), state });
    const file = new File([json], 'happywan-legacy.json', { type: 'application/json' });
    if (typeof file.text !== 'function') Object.defineProperty(file, 'text', { value: () => Promise.resolve(json) });

    const restored = await restoreSnapshotFromFile(file, { brushSize: 20, eraserSize: 20, brushColor: '#000000' });

    expect(restored.meta?.falModelId).toBe(QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID);
    expect(restored.meta?.happyWan).toEqual(settings);
  });
});
