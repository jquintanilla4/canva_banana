import { describe, expect, it } from 'vitest';
import { Tool, type CanvasImage, type Path } from '../../../types';
import { collectGenerationInputIds, createIdentityTokens, describeItemContent, digestPaths, digestSentStrokes } from '../runInputsDigest';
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

  it('notices when the picture moves or changes size under its strokes', () => {
    const picture = { ...fakeCanvasItem('a'), x: 0, y: 0, width: 100, height: 100, rotation: 0, naturalWidth: 200, naturalHeight: 200 } as CanvasImage;
    const before = digestSentStrokes([stroke()], picture);
    expect(digestSentStrokes([stroke()], { ...picture })).toEqual(before);
    expect(digestSentStrokes([stroke()], { ...picture, x: 10 }).hash).not.toBe(before.hash);
    expect(digestSentStrokes([stroke()], { ...picture, width: 50, height: 50 }).hash).not.toBe(before.hash);
    expect(digestSentStrokes([stroke()], null)).toEqual(digestPaths([stroke()]));
    expect(digestSentStrokes([], { ...picture, x: 10 })).toEqual(digestSentStrokes([], picture));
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

  it.each([
    { name: 'an SVG', type: 'image/svg+xml', rotation: 0, isRedrawn: true },
    { name: 'a GIF', type: 'image/gif', rotation: 0, isRedrawn: true },
    { name: 'a turned PNG', type: 'image/png', rotation: 0.5, isRedrawn: true },
    { name: 'a PNG', type: 'image/png', rotation: 0, isRedrawn: false },
  ])('notices a new size of $name only when the picture is sent at that size', ({ type, rotation, isRedrawn }) => {
    const tokenOf = createIdentityTokens();
    const picture = { ...fakeCanvasItem('a'), rotation, width: 100, height: 50, file: new File(['a'], 'a', { type }) } as CanvasImage;
    const describe = (item: CanvasImage) => JSON.stringify(describeItemContent([item], ['a'], tokenOf));
    expect(describe({ ...picture, width: 200, height: 100 }) !== describe(picture)).toBe(isRedrawn);
  });

  it('collects every canvas id a saved generation reads', () => {
    expect(collectGenerationInputIds({
      kind: 'video', prompt: '', provider: 'fal', primaryImageId: 'p', referenceImageIds: ['r'], referenceVideoIds: ['v'],
      referenceAudioIds: ['au'], elementImageIds: ['e'], videoLastFrameImageId: 'l', sourceVideoId: 's', sourceAudioId: 'sa',
    })).toEqual(['p', 'l', 's', 'sa', 'r', 'v', 'au', 'e']);
    expect(collectGenerationInputIds(undefined)).toEqual([]);
  });
});
