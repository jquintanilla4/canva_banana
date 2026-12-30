import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cropCanvasImage, exportCanvasImage } from '../imageOperations';
import { buildSnapshotBinaryFromState, restoreSnapshotFromFile, snapshotBinaryToBlob, type SnapshotMetaState } from '../snapshotService';
import { decodeSvgBytes, readBlobBytes, SVG_MIME_TYPE } from '../svgMedia';
import { openSvgLayers, prepareSvgLayerEdit, renderSvgLayers, serializeSvgLayers } from '../svgLayers';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../test/fakeAgentHost';
import { listItemsTool } from '../canvasAgent/tools/inspectTools';
import { editSvgLayersTool } from '../canvasAgent/tools/svgLayerTools';
import { EMPTY_NODE_GRAPH } from '../nodeGraph/types';

const art = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200">
  <defs><linearGradient id="gold"><stop stop-color="gold"/></linearGradient></defs>
  <rect id="paper" width="400" height="200" fill="url(#gold)"/>
  <g id="headline" transform="rotate(10)">
    <path id="line" d="M 0 50 L 200 50" stroke="blue"/>
    <text id="title" x="20" y="80"><title>Title</title>Jazz</text>
  </g>
</svg>`;
const image = (xml = art) => fakeCanvasItem('poster', {
  file: new File([xml], 'poster.svg', { type: SVG_MIME_TYPE }),
  element: Object.assign(document.createElement('img'), { width: 400, height: 200 }),
  width: 400, height: 200, naturalWidth: 400, naturalHeight: 200, x: 90, y: 40, rotation: 0.3,
});
const text = async (file: File) => decodeSvgBytes(await readBlobBytes(file));

beforeEach(() => {
  vi.stubGlobal('Image', class {
    onload?: () => void;
    naturalWidth = 400;
    naturalHeight = 200;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:test');
    static revokeObjectURL = vi.fn();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('SVG layers', () => {
  it('keeps structure and definitions, changes only the requested elements and escapes text', async () => {
    const input = image();
    const doc = await openSvgLayers(input);
    expect(doc.layers.map(layer => [layer.name, layer.parent])).toEqual([
      ['headline', null], ['Title', 1], ['line', 1], ['paper', null],
    ]);
    const scene = renderSvgLayers(doc, [
      { id: 1, dx: 5, dy: -2, opacity: 0.45 },
      { id: 2, text: '<script>東京 & Seoul</script>', fill: '#345678', order: 'backward' },
      { id: 3, stroke: '#112233', visible: false },
    ]);
    expect(scene.layers.map(layer => layer.id)).toEqual([1, 3, 2, 4]);
    expect(scene.layers[0].opacity).toBeCloseTo(0.45);
    expect(scene.layers[1].visible).toBe(false);
    expect(scene.root.querySelector('script')).toBeNull();
    expect(scene.root.querySelector('#title title')?.textContent).toBe('Title');
    expect(scene.root.querySelector('#headline')?.getAttribute('transform')).toBe('translate(5 -2) rotate(10)');
    expect(scene.root.querySelector('#gold')).not.toBeNull();
    expect(scene.root.querySelector('#paper')?.getAttribute('fill')).toBe('url(#gold)');
    expect(serializeSvgLayers(scene.root)).toContain('&lt;script&gt;東京 &amp; Seoul');
    expect(doc.layers[1].text).toBe('Jazz');
    expect(await text(input.file)).toBe(art);
  });

  it('reads embedded paint and opacity without changing the original stylesheet', async () => {
    const styles = '<style>.ink { fill: red; opacity: 40% } #headline { stroke: blue }</style>';
    const doc = await openSvgLayers(image(art.replace('<defs>', styles + '<defs>').replace('<text ', '<text class="ink" ')));
    expect(doc.layers[1]).toMatchObject({ fill: 'red', stroke: 'blue', opacity: 0.4 });
    const scene = renderSvgLayers(doc, [{ id: 2, opacity: 0.75, fill: '#123456' }]);
    expect(scene.layers[1]).toMatchObject({ opacity: 0.75, stroke: 'blue' });
    expect(scene.layers[1].fill).not.toBe('red');
    expect(serializeSvgLayers(scene.root)).toContain(styles);
  });

  it('edits a single span, preserves its siblings and rejects invalid operations', async () => {
    const doc = await openSvgLayers(image(art.replace('Jazz', '<tspan>one</tspan><tspan>two</tspan>')));
    expect(doc.layers[1].text).toBeUndefined();
    expect(renderSvgLayers(doc, [{ id: 3, text: 'three' }]).root.querySelector('text')?.textContent).toBe('Titleonethree');
    for (const edit of [{ id: 2, text: 'flatten' }, { id: 1, order: 'forward' as const }, { id: 99 }, { id: 1, opacity: NaN }, { id: 5, fill: 'url(bad)' }]) {
      expect(() => renderSvgLayers(doc, [edit])).toThrow();
    }
  });

  it('keeps vector edits, crop and placement across save, reopen and original SVG download', async () => {
    const input = await cropCanvasImage(image(), { x: 10, y: 15, width: 200, height: 100 });
    const original = await openSvgLayers(input);
    const edited = await prepareSvgLayerEdit(input, original, renderSvgLayers(original, [{ id: 2, text: '音楽' }]));
    expect(edited).toMatchObject({ id: input.id, x: input.x, y: input.y, rotation: input.rotation, width: 200, height: 100 });
    expect(edited.file).not.toBe(input.file);
    const binary = await buildSnapshotBinaryFromState({ images: [edited], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH, meta: {} as SnapshotMetaState });
    const restored = await restoreSnapshotFromFile(new File([snapshotBinaryToBlob(binary)], 'art.bcsnap'), { brushSize: 20, eraserSize: 20, brushColor: '#000000' });
    expect(edited.metadata?.revision).toBeTruthy();
    expect(edited.metadata?.revision).not.toBe(input.metadata?.revision);
    expect(restored.images[0].metadata?.revision).toBe(edited.metadata?.revision);
    const doc = await openSvgLayers(restored.images[0]);
    expect(doc.source.viewport).toEqual({ x: 10, y: 15, width: 200, height: 100 });
    expect(doc.layers[1].text).toBe('音楽');
    expect(await text(await exportCanvasImage(restored.images[0], { format: 'original' }))).toContain('音楽');
    expect(await text(await exportCanvasImage(input, { format: 'original' }))).toBe(art);
  });
});

describe('SVG layer tools', () => {
  const setup = async () => {
    const fake = createFakeAgentHost({ items: [image()] });
    const { context, approvals } = createToolContext(fake.host);
    const { result } = await listItemsTool.run({ svgLayersOf: 'poster' }, context);
    expect(result).toMatchObject({ total: 4, revision: 1 });
    expect(approvals).toEqual([]);
    return { ...fake, context, approvals };
  };
  const request = { id: 'poster', revision: 1, edits: [{ id: 2, text: 'Kyoto' }] };
  it('approves once, records an undoable local edit and rejects stale revisions', async () => {
    const { context, approvals, state, host } = await setup();
    const { card, result } = await editSvgLayersTool.run(request, context);
    expect(result).toMatchObject({ applied: true, changedLayerIds: [2] });
    expect(approvals).toMatchObject([{ toolClass: 'destructive', prompt: expect.stringContaining('Kyoto') }]);
    expect(await text(state.items[0].file)).toContain('Kyoto');
    await expect(editSvgLayersTool.run(request, context)).rejects.toThrow('SVG changed');
    expect(state.runs).toHaveLength(0);
    expect(card?.kind === 'canvasEdit' && card.editId && host.undoEdit(card.editId)).toBe(true);
    expect(await text(state.items[0].file)).toBe(art);
  });

  it('leaves declined or replaced items alone', async () => {
    const { host, context, state } = await setup();
    expect((await editSvgLayersTool.run(request, createToolContext(host, 'denied').context)).denied).toBe(true);
    expect(await text(state.items[0].file)).toBe(art);
    context.requestApproval = async () => {
      state.items = [image(art.replace('Jazz', 'Blues'))];
      return 'approved';
    };
    await expect(editSvgLayersTool.run(request, context)).rejects.toMatchObject({ code: 'svg_changed' });
    expect(await text(state.items[0].file)).toContain('Blues');
  });
});
