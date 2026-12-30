import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { getItemPreview } from '../useCanvasAgentHost';

const picture = (src: string) => {
  const element = document.createElement('img');
  element.src = src;
  Object.defineProperties(element, { complete: { value: true }, naturalWidth: { value: 40 }, naturalHeight: { value: 20 } });
  return { id: 'photo', mediaType: 'image', element, width: 40, height: 20 } as unknown as CanvasImage;
};

afterEach(() => { vi.restoreAllMocks(); });

describe('getItemPreview', () => {
  it('draws pictures whose file address was already released, once per picture', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
    const draw = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,abc');
    const item = picture('blob:http://localhost/released');
    expect(getItemPreview([item], 'photo')).toEqual({ mediaType: 'image', src: 'data:image/jpeg;base64,abc' });
    getItemPreview([item], 'photo');
    expect(draw).toHaveBeenCalledOnce();
  });

  it('keeps lasting addresses and reports missing items', () => {
    expect(getItemPreview([picture('data:image/png;base64,xyz')], 'photo')?.src).toBe('data:image/png;base64,xyz');
    expect(getItemPreview([], 'photo')).toBeNull();
  });
});
