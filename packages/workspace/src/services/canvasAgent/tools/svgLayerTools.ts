import { StringEnum } from '@earendil-works/pi-ai';
import { arr, bool, int, num, obj, opt, str, unsafe, type Static } from '@earendil-works/pi-schema';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle, commitPrepared } from './editTools';
import { assertKnownIds } from './paidRun';

const itemId = str({ maxLength: 128 });
const color = str({ pattern: '^#[0-9a-fA-F]{6}$' });
const svgLayerEditSchema = obj({
  id: int({ minimum: 1 }),
  text: opt(str()),
  fill: opt(color),
  stroke: opt(color),
  visible: opt(bool()),
  opacity: opt(num({ minimum: 0, maximum: 1 })),
  dx: opt(num()),
  dy: opt(num()),
  order: opt(StringEnum(['forward', 'backward'] as const)),
});

export const editSvgLayersTool = defineTool({
  name: 'edit_svg_layers',
  toolClass: 'destructive',
  description: 'Edit SVG layers locally in place after approval. Use revision and numeric layer IDs from list_items with svgLayersOf set to the canvas item id. Set text on a text leaf, fill or stroke on a shape or text (#RRGGBB), opacity (0–1), visibility, relative dx/dy in parent SVG units, or order within siblings. One undo restores the SVG. No paid generation.',
  parameters: obj({
    id: itemId,
    revision: int({ minimum: 1 }),
    edits: arr(unsafe<Static<typeof svgLayerEditSchema>>({ ...svgLayerEditSchema, minProperties: 2 }), { minItems: 1, maxItems: 100 }),
  }),
  run: async ({ id, revision, edits }, { host, requestApproval, signal }) => {
    assertKnownIds(host, [id]);
    assertCanvasIdle(host);
    const { source, image, summary } = await host.prepareSvgLayers(id, revision, edits);
    const assertCurrent = () => {
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn stopped.');
      assertCanvasIdle(host);
      if (host.getSnapshot().items.find(item => item.id === id) !== source) {
        throw new AgentToolError('svg_changed', 'The SVG changed. List its layers again.');
      }
    };
    assertCurrent();
    const decision = await requestApproval({
      tool: 'edit_svg_layers', toolClass: 'destructive', inputIds: [id], prompt: summary, details: [],
    });
    if (decision !== 'approved') return { denied: true, result: { id, applied: false, reason: 'declined' } };
    assertCurrent();
    const { applied, card } = await commitPrepared(host, [{ source, image, asCopy: false }], 'svgLayers');
    return {
      result: applied.length
        ? { id, applied: true, changedLayerIds: [...new Set(edits.map(edit => edit.id))], message: 'List layers again before another edit.' }
        : { id, applied: false, reason: 'svg_changed' },
      ...(card ? { card } : {}),
    };
  },
});
