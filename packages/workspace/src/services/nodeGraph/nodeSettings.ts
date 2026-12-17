import type { Translate } from '../../../../localization/index.mjs';
import type { PromptBarControl, PromptBarControlOption } from '../../components/promptBarControls';
import { localizeModelOption } from '../../localization/modelUiCopy';
import type { GraphView, ProducingNodeView } from './deriveGraph';
import { buildNodeModelControls, type NodeControlsContext } from './nodeControls';
import { resolveNodeInputs, type RunItem } from './recipe';
import { getControlError, getSourceDimensions } from './recipeSettings';
import { arrangeSettings, isSelectControl, trimDefaultNote } from './settingRows';

type NodeSettingsReading = { view: GraphView; images: readonly RunItem[] };

const SECONDS = /^(\d+(?:\.\d+)?)s?$/i;
const TIMES = /^(\d+(?:\.\d+)?)x$/i;

export const TIME_LABELS: ReadonlySet<string> = new Set(['model.label.duration', 'nodes.setting.firstShot', 'nodes.setting.secondShot']);
const OUTPUT_LABELS: ReadonlySet<string> = new Set([
  'model.label.images', 'model.label.duration', 'model.label.frames', 'model.label.nb3Layers', 'nodes.setting.scale', 'model.label.resolution', 'model.label.size',
]);

export const describeSettingValue = (option: PromptBarControlOption, shownLabel: string, isTime: boolean, t: Translate): string => {
  if (option.value === 'placeholder') return t('nodes.setting.default');
  const label = trimDefaultNote(option.label);
  const seconds = isTime ? SECONDS.exec(label)?.[1] : undefined;
  if (seconds) return t('nodes.setting.seconds', { count: seconds });
  if (TIMES.test(label)) return label.replace(/x$/i, '×');
  if (label === option.label) return shownLabel;
  const translated = localizeModelOption(label, t);
  return translated === label && shownLabel !== option.label ? shownLabel : translated;
};

const buildControlsContext = ({ view, images }: NodeSettingsReading, { id, node }: ProducingNodeView, tokenHubSeedanceEnabled: boolean): NodeControlsContext | null => {
  if (!node.recipe) return null;
  const { ids, promptText } = resolveNodeInputs(view, id, images);
  return {
    recipe: node.recipe, ids, prompt: promptText ?? node.recipe.prompt, tokenHubSeedanceEnabled,
    ...(node.kind === 'imageTool' ? { tool: node.tool } : {}),
    ideogram46SourceDimensions: getSourceDimensions(images, ids.primaryImageId),
  };
};

export const listNodeControls = (reading: NodeSettingsReading, node: ProducingNodeView, tokenHubSeedanceEnabled: boolean): readonly PromptBarControl[] => {
  const context = buildControlsContext(reading, node, tokenHubSeedanceEnabled);
  return context ? buildNodeModelControls(context) : [];
};

export const findSettingsError = (reading: NodeSettingsReading, node: ProducingNodeView, tokenHubSeedanceEnabled: boolean): string | undefined => (
  getControlError(listNodeControls(reading, node, tokenHubSeedanceEnabled))
);

export const describeOutputSettings = (controls: readonly PromptBarControl[], locale: string, t: Translate): string[] => (
  arrangeSettings(controls).flatMap(({ rows }) => rows.flat()).flatMap(({ control, labelKey }) => {
    if (!labelKey || !OUTPUT_LABELS.has(labelKey) || !isSelectControl(control)) return [];
    const option = control.options.find(({ value }) => value === control.value);
    if (!option) return [];
    const shown = option.labelKey ? t(option.labelKey) : locale === 'en' ? option.label : localizeModelOption(option.label, t);
    return [t('nodes.chain.detail', { label: t(labelKey), value: describeSettingValue(option, shown, TIME_LABELS.has(labelKey), t) })];
  })
);
