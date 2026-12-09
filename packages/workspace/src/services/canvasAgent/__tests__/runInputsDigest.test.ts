import { describe, expect, it } from 'vitest';
import { Tool, type CanvasImage, type Path } from '../../../types';
import { collectGenerationInputIds, createIdentityTokens, describeItemContent, digestPaths } from '../runInputsDigest';
import { fakeCanvasItem } from '../../../test/fakeAgentHost';

const stroke = (overrides: Partial<Path> = {}): Path => ({ points: [{ x: 1, y: 2 }, { x: 3, y: 4 }], color: '#f00', size: 4, tool: Tool.ANNOTATE, ...overrides });

describe('run input digests', () => {
  it('hashes strokes stably and changes on any stroke change', () => {
    const base = digestPaths([stroke()]);
    expect(digestPaths([stroke()])).toEqual(base);
    expect(base.count).toBe(1);
    expect(digestPaths([stroke({ points: [{ x: 1, y: 2 }, { x: 3, y: 5 }] })]).hash).not.toBe(base.hash);
    expect(digestPaths([stroke({ color: '#0f0' })]).hash).not.toBe(base.hash);
    expect(digestPaths([stroke({ size: 5 })]).hash).not.toBe(base.hash);
    expect(digestPaths([stroke(), stroke()]).count).toBe(2);
  });

  it('describes item content without position and notices a replaced file', () => {
    const tokenOf = createIdentityTokens();
    const file = new File(['a'], 'a.png');
    const item = { ...fakeCanvasItem('a'), rotation: 0, naturalWidth: 512, naturalHeight: 512, file } as CanvasImage;
    const before = describeItemContent([item], ['a'], tokenOf);
    expect(describeItemContent([{ ...item, x: 99, y: 99 }], ['a'], tokenOf)).toEqual(before);
    expect(describeItemContent([{ ...item, file: new File(['b'], 'a.png') }], ['a'], tokenOf)).not.toEqual(before);
    expect(describeItemContent([{ ...item, rotation: 90 }], ['a'], tokenOf)).not.toEqual(before);
    expect(describeItemContent([], ['a'], tokenOf)).toEqual([['a', null]]);
  });

  it('collects every canvas id a saved generation reads', () => {
    expect(collectGenerationInputIds({
      kind: 'video', prompt: '', provider: 'fal', primaryImageId: 'p', referenceImageIds: ['r'], referenceVideoIds: ['v'],
      referenceAudioIds: ['au'], elementImageIds: ['e'], videoLastFrameImageId: 'l', sourceVideoId: 's', sourceAudioId: 'sa',
    })).toEqual(['p', 'l', 's', 'sa', 'r', 'v', 'au', 'e']);
    expect(collectGenerationInputIds(undefined)).toEqual([]);
  });
});
