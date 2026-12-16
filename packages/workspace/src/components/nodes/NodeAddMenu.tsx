import { useLocale } from '../../localization/LocaleProvider';
import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import { createChosenNode, isToolChoice, type AddChoice } from '../../services/nodeGraph/newNodes';
import { IMAGE_TOOLS } from '../../services/nodeGraph/toolModels';
import type { NodePortType } from '../../services/nodeGraph/types';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import { getNodePorts } from '../../services/nodeGraph/ports';
import { GOOGLE_LABEL, GOOGLE_PICKER_ID, type NodeModels } from '../../hooks/useNodeModels';
import { AiTextNodeIcon, AutoDownloadNodeIcon, GenerateImageNodeIcon, GenerateVideoNodeIcon, LayerizeNodeIcon, PictureNodeIcon, RemoveBackgroundNodeIcon, TextNodeIcon, UpscaleNodeIcon, WorkflowsIcon } from '../Icons';
import { NodeMenuList, type NodeMenuItem } from './NodeMenu';
import type { PopoverAnchor } from './NodePopover';

export const getAddLabelKey = (choice: AddChoice): MessageKey => {
  if (isToolChoice(choice)) return `nodes.kind.${choice}`;
  return `nodes.add.${choice === GOOGLE_PICKER_ID ? 'image' : choice}`;
};

export type AddFilter = { gives: NodePortType } | { takes: readonly NodePortType[] };

const ICONS = {
  image: GenerateImageNodeIcon, video: GenerateVideoNodeIcon, text: TextNodeIcon, aiText: AiTextNodeIcon, media: PictureNodeIcon, google: GenerateImageNodeIcon,
  autoDownload: AutoDownloadNodeIcon, upscale: UpscaleNodeIcon, removeBackground: RemoveBackgroundNodeIcon, layerize: LayerizeNodeIcon,
} as const;

const getOutputs = (choice: AddChoice): readonly NodePortType[] => {
  if (choice === 'media') return ['image', 'video', 'audio'];
  if (choice === 'aiText') return ['text'];
  if (choice === 'autoDownload') return [];
  return [choice === GOOGLE_PICKER_ID || isToolChoice(choice) ? 'image' : choice];
};

const getIconColor = (choice: AddChoice): string => getPortColor(getOutputs(choice)[0] ?? 'text');

const fitsFilter = (choice: AddChoice, filter: AddFilter | undefined, models: NodeModels): boolean => {
  if (!filter) return true;
  if ('takes' in filter) return getOutputs(choice).some(type => filter.takes.includes(type));
  return getNodePorts(createChosenNode(choice, models)).some(port => port.accepts.includes(filter.gives));
};

const getAddChoices = (models: NodeModels, filter?: AddFilter): AddChoice[] => {
  const choices: AddChoice[] = ['image', 'video', 'text', 'aiText', 'media', ...(models.hasGoogle ? [GOOGLE_PICKER_ID] as const : []), ...IMAGE_TOOLS, 'autoDownload'];
  return choices.filter(choice => fitsFilter(choice, filter, models));
};

export const getToolItems = (t: Translate, onAdd: (choice: AddChoice) => void): NodeMenuItem[] => (['aiText', ...IMAGE_TOOLS, 'autoDownload'] as const).map(choice => ({
  id: choice, label: t(getAddLabelKey(choice)), Icon: ICONS[choice], iconColor: getIconColor(choice), startsGroup: choice === IMAGE_TOOLS[0] || choice === 'autoDownload', onSelect: () => onAdd(choice),
}));

export const NodeAddMenu = ({ anchor, filter, models, onAdd, onOpenWorkflows, onClose }: {
  anchor: PopoverAnchor;
  filter?: AddFilter;
  models: NodeModels;
  onAdd: (choice: AddChoice) => void;
  onOpenWorkflows: () => void;
  onClose: (restoreFocus: boolean) => void;
}) => {
  const { t } = useLocale();
  const getLabel = (choice: AddChoice): string => (
    choice === GOOGLE_PICKER_ID ? t('nodes.add.providerImage', { provider: models.mapModels([{ value: GOOGLE_PICKER_ID, label: GOOGLE_LABEL }])[0].label }) : t(getAddLabelKey(choice))
  );
  const items: NodeMenuItem[] = getAddChoices(models, filter).map(choice => ({
    id: choice, label: getLabel(choice), Icon: ICONS[choice], iconColor: getIconColor(choice), startsGroup: choice === IMAGE_TOOLS[0] || choice === 'autoDownload', onSelect: () => onAdd(choice),
  }));
  const workflows: NodeMenuItem = { id: 'workflows', label: t('nodes.workflows.title'), Icon: WorkflowsIcon, startsGroup: true, onSelect: onOpenWorkflows };
  return <NodeMenuList anchor={anchor} label={t('nodes.add.button')} items={filter ? items : [...items, workflows]} emptyText={t('nodes.add.none')} onClose={onClose} />;
};
