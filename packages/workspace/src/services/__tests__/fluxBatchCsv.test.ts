import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFluxBatchUpload, previewFluxBatchCsv } from '../fluxBatchCsv';
import { resolveFlux3ImageRunSettings } from '../flux3ImageRunSettings';

afterEach(() => vi.unstubAllGlobals());

describe('FLUX batch CSV import', () => {
  it('handles BOM, quoted newlines, quoted commas, and missing prompts', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const file = new Blob(['\uFEFFtitle,prompt\r\nFirst,"A red fox,\r\nat night"\r\nSecond,\r\n\r\nLast,A blue fox']);
    const preview = await previewFluxBatchCsv(file);
    expect(preview).toEqual({
      rowCount: 3,
      columns: [
        { name: 'title', count: 3, examples: [{ row: 2, prompt: 'First' }, { row: 3, prompt: 'Second' }, { row: 5, prompt: 'Last' }], missing: [] },
        { name: 'prompt', count: 2, examples: [{ row: 2, prompt: 'A red fox,\r\nat night' }, { row: 5, prompt: 'A blue fox' }], missing: [3] },
      ],
    });
    const settings = resolveFlux3ImageRunSettings({ kind: 'text_to_image', flux3ImageAspectRatio: '16:9', flux3ImageResolution: '2k' });
    const payload = await buildFluxBatchUpload(file, 1, settings);
    expect((await payload.text()).trim().split('\n').map(line => JSON.parse(line))).toEqual([
      { sourceRow: 2, input: { prompt: 'A red fox,\r\nat night', aspect_ratio: '16:9', resolution: '2k', safety_tolerance: 4, output_format: 'png', sync_mode: false } },
      { sourceRow: 5, input: { prompt: 'A blue fox', aspect_ratio: '16:9', resolution: '2k', safety_tolerance: 4, output_format: 'png', sync_mode: false } },
    ]);
  });

  it('keeps the 1,000-row preview bounded while preserving every row in the confirmed payload', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const csv = ['prompt\n', ...Array.from({ length: 1000 }, (_, index) => `Prompt ${index + 1}\n`)].join('');
    const file = new Blob([csv]);
    const preview = await previewFluxBatchCsv(file);
    expect(preview.columns[0].count).toBe(1000);
    expect(preview.columns[0].examples).toHaveLength(5);
    const upload = await buildFluxBatchUpload(file, 0, resolveFlux3ImageRunSettings({ kind: 'text_to_image' }));
    expect((await upload.text()).trim().split('\n')).toHaveLength(1000);
  });

  it('rejects malformed CSV', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    await expect(previewFluxBatchCsv(new Blob(['prompt\n"unfinished']))).rejects.toThrow();
  });
});
