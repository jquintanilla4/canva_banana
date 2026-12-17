import type { NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import { deriveGraphView, type ProducingNodeView } from '../../nodeGraph/deriveGraph';
import { editNode } from '../../nodeGraph/graphEdits';
import { withNodeRecipe, type NodeRecipe } from '../../nodeGraph/types';
import { isProducingView } from '../../nodeGraph/deriveGraph';

type RecipePreview = { reading: NodeGraphReading; node: ProducingNodeView };

export const previewRecipe = (reading: NodeGraphReading, node: ProducingNodeView, recipe: NodeRecipe): RecipePreview => {
  if (recipe === node.node.recipe) return { reading, node };
  const edited = editNode(reading.graph, reading.view, node.id, { kind: node.node.kind, update: current => withNodeRecipe(current, recipe) }, () => crypto.randomUUID());
  if (!edited) return { reading, node };
  const view = deriveGraphView(reading.images, edited.graph);
  const shown = view.nodes.find(({ id }) => id === edited.nodeId);
  return shown && isProducingView(shown) ? { reading: { ...reading, graph: edited.graph, view }, node: shown } : { reading, node };
};
