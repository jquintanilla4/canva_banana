import type { NodeSettingsScratchHandle } from '../../../components/nodes/NodeSettingsScratch';
import type { NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import type { NodeModels } from '../../../hooks/useNodeModels';
import type { ProducingNodeView } from '../../nodeGraph/deriveGraph';
import { buildNodeModelControls } from '../../nodeGraph/nodeControls';
import { getNodePorts } from '../../nodeGraph/ports';
import { withNodeRecipe, type NodeInputPortId, type NodeRecipe } from '../../nodeGraph/types';
import { describeSettingsControls, exposeSettingsControls } from '../exposedSettings';
import { describeControl } from '../tools/settingsTools';
import type { AgentNodeApplied, AgentPortMode, AgentSettingsControl } from '../types';
import { getControlsContext, listNodeInputs } from './describeNodes';
import { previewRecipe } from './previewRecipe';
import { changeNodeSettings } from './settingsSession';

const MODE_CONTROL = /mode|variant/i;
const FRAME_PORTS: ReadonlySet<NodeInputPortId> = new Set(['start', 'end']);

const listExposedModes = (reading: NodeGraphReading, node: ProducingNodeView, recipe: NodeRecipe, models: NodeModels): AgentSettingsControl[] => {
  const controls = describeSettingsControls(buildNodeModelControls(getControlsContext(reading, node.id, recipe, models)));
  const exposed = exposeSettingsControls(models.names, controls);
  return controls.flatMap(({ id, disabled, options }, index) => (MODE_CONTROL.test(id) && !disabled && options.length > 1 ? [exposed[index]] : []));
};

export const listModeControls = (reading: NodeGraphReading, node: ProducingNodeView, models: NodeModels) => (
  node.node.recipe ? listExposedModes(reading, node, node.node.recipe, models).map(describeControl) : []
);

export const hasPort = (node: ProducingNodeView, recipe: NodeRecipe, port: NodeInputPortId): boolean => (
  getNodePorts(withNodeRecipe(node.node, recipe)).some(({ id }) => id === port)
);

export const needsPortMode = (node: ProducingNodeView, recipe: NodeRecipe, port: NodeInputPortId | undefined): port is 'start' | 'end' => (
  port !== undefined && FRAME_PORTS.has(port) && node.node.kind === 'generate' && !hasPort(node, recipe, port)
);

const countUsedInputs = ({ reading, node }: { reading: NodeGraphReading; node: ProducingNodeView }): number => (
  listNodeInputs(reading, node.id).filter(({ active, missing }) => active && !missing).length
);

type PortModeOutcome = { recipe: NodeRecipe; applied: AgentNodeApplied } | { modes: AgentPortMode[] };

export const findPortMode = async (
  scratch: NodeSettingsScratchHandle | null, models: NodeModels, reading: NodeGraphReading, node: ProducingNodeView,
  { recipe, port, fixedControls }: { recipe: NodeRecipe; port: NodeInputPortId; fixedControls: readonly string[] },
): Promise<PortModeOutcome> => {
  const current = previewRecipe(reading, node, recipe);
  const usedInputs = countUsedInputs(current);
  const candidates = listExposedModes(reading, node, recipe, models).filter(({ id }) => !fixedControls.includes(id)).flatMap(control => (
    control.options.filter(({ value, disabled }) => value !== control.value && !disabled).map(({ value, label }) => ({ control: control.id, name: control.label, value, label }))
  ));
  const found: Array<{ recipe: NodeRecipe; name: string; mode: AgentPortMode }> = [];
  for (const { control, name, value, label } of candidates) {
    const tried = await changeNodeSettings(scratch, models.names, {
      context: getControlsContext(current.reading, current.node.id, recipe, models), settings: [{ control, value }],
    });
    if (tried.applied.length === 0 || !hasPort(node, tried.recipe, port)) continue;
    const dropsInputs = countUsedInputs(previewRecipe(reading, node, tried.recipe)) < usedInputs;
    found.push({ recipe: tried.recipe, name, mode: { control, value, label, ...(dropsInputs ? { dropsInputs: true } : {}) } });
  }
  const [only, ...others] = found;
  return only && others.length === 0 && !only.mode.dropsInputs
    ? { recipe: only.recipe, applied: { field: 'settings', control: only.mode.control, label: only.name, value: only.mode.label, neededForPort: port } }
    : { modes: found.map(({ mode }) => mode) };
};
