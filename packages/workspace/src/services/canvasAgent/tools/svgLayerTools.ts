import { Type } from 'typebox';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle, commitPrepared } from './editTools';
import { assertKnownIds } from './paidRun';

const itemId = Type.String({ maxLength: 128 });
const color = Type.String({ pattern: '^#[0-9a-fA-F]{6}$' });

export const editSvgLayersTool = defineTool({
  name: 'edit_svg_layers',
  toolClass: 'destructive',
  description: 'Edit SVG layers locally in place after approval. Use revision and numeric layer IDs from list_items with svgLayersOf set to the canvas item id. Set text on a text leaf, fill or stroke on a shape or text (#RRGGBB), opacity (0–1), visibility, relative dx/dy in parent SVG units, or order within siblings. One undo restores the SVG. No paid generation.',
  parameters: Type.Object({
    id: itemId,
    revision: Type.Integer({ minimum: 1 }),
    edits: Type.Array(Type.Object({
      id: Type.Integer({ minimum: 1 }),
      text: Type.Optional(Type.String()),
      fill: Type.Optional(color),
      stroke: Type.Optional(color),
      visible: Type.Optional(Type.Boolean()),
      opacity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
      dx: Type.Optional(Type.Number()),
      dy: Type.Optional(Type.Number()),
      order: Type.Optional(Type.Union([Type.Literal('forward'), Type.Literal('backward')])),
    }, { additionalProperties: false, minProperties: 2 }), { minItems: 1, maxItems: 100 }),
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
