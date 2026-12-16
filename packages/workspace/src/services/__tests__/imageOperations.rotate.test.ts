import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { resizeCanvasImage, rotateCanvasImage } from '../imageOperations';
import { readBlobBytes } from '../svgMedia';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="10" height="10"/></svg>';
const drawn = { setTransform: vi.fn(), drawImage: vi.fn() };
const encoded: Array<{ type: string; width: number; height: number }> = [];
let naturalSize = { width: 200, height: 100 };

const source = (type: string, name: string, overrides: Partial<CanvasImage> = {}): CanvasImage => ({
  id: 'photo', file: new File([type === 'image/svg+xml' ? SVG : 'pixels'], name, { type }), mediaType: 'image',
  element: Object.assign(document.createElement('img'), { width: 200, height: 100 }),
  x: 10, y: 20, width: 400, height: 200, naturalWidth: 200, naturalHeight: 100, rotation: 0, isFavorite: true, metadata: { source: 'imported', revision: 'old' }, ...overrides,
});
const openSvg = async (file: Blob) => new DOMParser().parseFromString(new TextDecoder().decode(await readBlobBytes(file)), 'image/svg+xml').documentElement;
const turn = { degrees: 90, flipHorizontal: false, flipVertical: false };

beforeEach(() => {
  encoded.length = 0;
  naturalSize = { width: 200, height: 100 };
  vi.stubGlobal('Image', class {
    onload?: () => void;
    naturalWidth = naturalSize.width;
    naturalHeight = naturalSize.height;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:test');
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => drawn as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, done, type = 'image/png') {
    naturalSize = { width: this.width, height: this.height };
    encoded.push({ type, ...naturalSize });
    done(new Blob(['made'], { type }));
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const movePoint = ([a, b, c, d, e, f]: number[], x: number, y: number) => [a * x + c * y + e, b * x + d * y + f].map(value => Math.round(value * 100) / 100);

describe('turning and flipping pixels', () => {
  it.each([['image/png', 'photo.png'], ['image/jpeg', 'photo.jpg'], ['image/webp', 'photo.webp']])('keeps %s for a quarter turn, with a new file, a new revision and the same centre', async (type, name) => {
    const photo = source(type, name);
    const turned = await rotateCanvasImage(photo, turn);
    expect(encoded).toEqual([{ type, width: 100, height: 200 }]);
    expect(turned.file.name).toBe(name.replace('.', '-rotated.'));
    expect(turned).toMatchObject({ id: 'photo', naturalWidth: 100, naturalHeight: 200, width: 200, height: 400, x: 110, y: -80, metadata: { source: 'imported' } });
    expect(turned.metadata?.revision).not.toBe('old');
    expect(photo).toMatchObject({ width: 400, metadata: { revision: 'old' } });
  });

  it('gives PNG for any other angle, so the corners stay clear', async () => {
    const turned = await rotateCanvasImage(source('image/jpeg', 'photo.jpg'), { ...turn, degrees: 30 });
    expect(encoded).toEqual([{ type: 'image/png', width: 224, height: 187 }]);
    expect(turned.file).toMatchObject({ name: 'photo-rotated.png', type: 'image/png' });
  });

  it.each([
    ['a quarter turn clockwise', turn, [100, 0], [0, 0]],
    ['a quarter turn the other way', { ...turn, degrees: -90 }, [0, 200], [100, 200]],
    ['a flip across', { degrees: 0, flipHorizontal: true, flipVertical: false }, [200, 0], [200, 100]],
    ['a flip down', { degrees: 0, flipHorizontal: false, flipVertical: true }, [0, 100], [0, 0]],
    ['a flip across before a quarter turn', { ...turn, flipHorizontal: true }, [100, 200], [0, 200]],
  ] as const)('puts the corners in the right place for %s', async (_name, options, topLeft, bottomLeft) => {
    await rotateCanvasImage(source('image/png', 'photo.png'), options);
    const matrix = drawn.setTransform.mock.calls[0];
    expect([movePoint(matrix, 0, 0), movePoint(matrix, 0, 100)]).toEqual([topLeft, bottomLeft]);
    expect(drawn.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 200, 100);
  });

  it('wraps an SVG without drawing it', async () => {
    const turned = await rotateCanvasImage(source('image/svg+xml', 'logo.svg'), { ...turn, flipHorizontal: true });
    const root = await openSvg(turned.file);
    expect(encoded).toEqual([]);
    expect([root.getAttribute('width'), root.getAttribute('height'), root.getAttribute('viewBox')]).toEqual(['100', '200', '0 0 100 200']);
    const matrix = /matrix\((.+)\)/.exec(root.querySelector('image')?.getAttribute('transform') ?? '')?.[1].split(' ').map(Number) ?? [];
    expect(movePoint(matrix, 0, 0)).toEqual([100, 200]);
    expect(turned.file).toMatchObject({ name: 'logo-rotated.svg', type: 'image/svg+xml' });
  });
});

describe('resizing the pixels of every kind of image', () => {
  it.each([['image/png', 'photo.png', '.png'], ['image/jpeg', 'photo.jpeg', '.jpg']])('keeps %s', async (type, name, extension) => {
    const resized = await resizeCanvasImage(source(type, name), 50, 25, { pixels: true });
    expect(encoded).toEqual([{ type, width: 50, height: 25 }]);
    expect(resized).toMatchObject({ width: 50, height: 25, naturalWidth: 50, naturalHeight: 25 });
    expect(resized.file.name).toBe(`photo-resized${extension}`);
  });

  it('gives an SVG a new size and keeps it an SVG', async () => {
    const logo = source('image/svg+xml', 'logo.svg');
    const resized = await resizeCanvasImage(logo, 50, 25, { pixels: true });
    const root = await openSvg(resized.file);
    expect(encoded).toEqual([]);
    expect([root.getAttribute('width'), root.getAttribute('height'), root.getAttribute('viewBox')]).toEqual(['50', '25', '0 0 200 100']);
    expect(resized.file).toMatchObject({ name: 'logo-resized.svg', type: 'image/svg+xml' });
    expect(resized.metadata?.revision).not.toBe('old');
  });

  it('gives a PNG of the first frame of a GIF', async () => {
    const resized = await resizeCanvasImage(source('image/gif', 'loop.gif'), 50, 25, { pixels: true });
    expect(encoded).toEqual([{ type: 'image/png', width: 50, height: 25 }]);
    expect(resized.file).toMatchObject({ name: 'loop-resized.png', type: 'image/png' });
  });

  it.each([['image/svg+xml', 'logo.svg'], ['image/gif', 'loop.gif']])('still changes only the drawn size of %s on the canvas', async (type, name) => {
    const original = source(type, name);
    const resized = await resizeCanvasImage(original, 50, 25);
    expect(resized).toEqual({ ...original, width: 50, height: 25, x: 185, y: 107.5 });
    expect(resized.file).toBe(original.file);
  });
});
