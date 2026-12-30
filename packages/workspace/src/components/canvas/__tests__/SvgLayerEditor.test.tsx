import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../../localization/LocaleProvider';
import { fakeCanvasItem } from '../../../test/fakeAgentHost';
import { SvgLayerEditor } from '../SvgLayerEditor';
import { pickLayer } from '../svgLayerGeometry';

vi.mock('../svgLayerGeometry', () => ({
  pickLayer: vi.fn(),
  selectedLayerBounds: async () => ({ top: 0, left: 0, width: 1, height: 1 }),
  svgBlob: () => new Blob(),
  textMatrix: () => ({ a: 1, b: 0, c: 0, d: 1 }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('double-clicks into the picked text, shares the inspector draft and cancels only the latest edit', async () => {
  vi.stubGlobal('Image', class { decode = async () => undefined; });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:preview';
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.open = true;
  });
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(() => undefined);
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><text>Nightfall</text><rect width="10" height="10"/></svg>';
  const image = fakeCanvasItem('sample', {
    file: new File([xml], 'art.svg', { type: 'image/svg+xml' }),
    element: Object.assign(document.createElement('img'), { width: 400, height: 200 }),
  });
  const close = vi.fn();
  render(<LocaleProvider standalone hasDesktopBridge={false}>
    <SvgLayerEditor image={image} onClose={close} onApply={vi.fn()} />
  </LocaleProvider>);
  const preview = await screen.findByRole('img', { name: 'SVG canvas' });
  const inline = { name: 'Edit text on artwork' };
  vi.mocked(pickLayer).mockResolvedValue(2);
  fireEvent.doubleClick(preview);
  const first = await screen.findByRole('textbox', inline);
  fireEvent.change(first, { target: { value: 'Sunrise' } });
  const inspector = screen.getByRole('textbox', { name: 'Text' }) as HTMLInputElement;
  expect(inspector.value).toBe('Sunrise');
  fireEvent.keyDown(first, { key: 'Enter' });
  expect(screen.queryByRole('textbox', inline)).toBeNull();
  fireEvent.doubleClick(preview);
  const second = await screen.findByRole('textbox', inline);
  fireEvent.change(second, { target: { value: 'Dawn' } });
  fireEvent.keyDown(second, { key: 'Escape' });
  expect(inspector.value).toBe('Sunrise');
  expect(close).not.toHaveBeenCalled();
  vi.mocked(pickLayer).mockResolvedValue(1);
  fireEvent.doubleClick(preview);
  await screen.findByRole('button', { name: 'Layer 1', pressed: true });
  expect(screen.queryByRole('textbox')).toBeNull();
});
