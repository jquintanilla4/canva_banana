import { useLocale } from '../../localization/LocaleProvider';
import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import { createChosenNode, isMediaToolChoice, isToolChoice, type AddChoice } from '../../services/nodeGraph/newNodes';
import { getFixedOutputType } from '../../services/nodeGraph/mediaTools';
import { IMAGE_TOOLS } from '../../services/nodeGraph/toolModels';
import type { NodePortType } from '../../services/nodeGraph/types';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import { getNodePorts } from '../../services/nodeGraph/ports';
import { GOOGLE_LABEL, GOOGLE_PICKER_ID, type NodeModels } from '../../hooks/useNodeModels';
import {
  AiTextNodeIcon, AutoDownloadNodeIcon, CaptureFrameNodeIcon, CropNodeIcon, ExtractAudioNodeIcon, GenerateImageNodeIcon, GenerateVideoNodeIcon, LayerizeNodeIcon,
  PictureNodeIcon, RemoveBackgroundNodeIcon, ResizeNodeIcon, RotateNodeIcon, SeparateStemsNodeIcon, TextNodeIcon, TranscribeNodeIcon, TrimNodeIcon, UpscaleNodeIcon, WorkflowsIcon,
} from '../Icons';
import { NodeMenuList, type NodeMenuItem } from './NodeMenu';
import type { PopoverAnchor } from './NodePopover';

export const getAddLabelKey = (choice: AddChoice): MessageKey => {
  if (isToolChoice(choice) || isMediaToolChoice(choice) || choice === 'transcribe' || choice === 'separateStems') return `nodes.kind.${choice}`;
  return `nodes.add.${choice === GOOGLE_PICKER_ID ? 'image' : choice}`;
};

export type AddFilter = { gives: NodePortType } | { takes: readonly NodePortType[] };

export const ADD_ICONS: Readonly<Record<AddChoice, typeof PictureNodeIcon>> = {
  image: GenerateImageNodeIcon, video: GenerateVideoNodeIcon, text: TextNodeIcon, aiText: AiTextNodeIcon, media: PictureNodeIcon, google: GenerateImageNodeIcon,
  autoDownload: AutoDownloadNodeIcon, upscale: UpscaleNodeIcon, removeBackground: RemoveBackgroundNodeIcon, layerize: LayerizeNodeIcon,
  crop: CropNodeIcon, resize: ResizeNodeIcon, rotate: RotateNodeIcon, captureFrame: CaptureFrameNodeIcon, trim: TrimNodeIcon, extractAudio: ExtractAudioNodeIcon,
  separateStems: SeparateStemsNodeIcon, transcribe: TranscribeNodeIcon,
};

const getOutputs = (choice: AddChoice): readonly NodePortType[] => {
  if (choice === 'media') return ['image', 'video', 'audio'];
  if (choice === 'aiText' || choice === 'transcribe') return ['text'];
  if (choice === 'separateStems') return ['audio'];
  if (choice === 'autoDownload') return [];
  if (isMediaToolChoice(choice)) {
    const type = getFixedOutputType(choice);
    return type ? [type] : ['video', 'audio'];
  }
  return [choice === GOOGLE_PICKER_ID || isToolChoice(choice) ? 'image' : choice];
};

export const getAddIconColor = (choice: AddChoice): string => getPortColor(getOutputs(choice)[0] ?? 'text');

const fitsFilter = (choice: AddChoice, filter: AddFilter | undefined, models: NodeModels): boolean => {
  if (!filter) return true;
  if ('takes' in filter) return getOutputs(choice).some(type => filter.takes.includes(type));
  return getNodePorts(createChosenNode(choice, models)).some(port => port.accepts.includes(filter.gives));
};

const IMAGE_SECTION: readonly AddChoice[] = [...IMAGE_TOOLS, 'crop', 'resize', 'rotate'];
const MEDIA_SECTION: readonly AddChoice[] = ['captureFrame', 'trim', 'extractAudio', 'separateStems', 'transcribe'];
const TOOL_SECTIONS: readonly { headingKey?: MessageKey; choices: readonly AddChoice[] }[] = [
  { headingKey: 'nodes.add.section.imageTools', choices: IMAGE_SECTION },
  { headingKey: 'nodes.add.section.mediaTools', choices: MEDIA_SECTION },
  { choices: ['autoDownload'] },
];

type ItemBuilder = { getLabel: (choice: AddChoice) => string; t: Translate; onAdd: (choice: AddChoice) => void };

const toItem = (choice: AddChoice, { getLabel, onAdd }: ItemBuilder): NodeMenuItem => ({
  id: choice, label: getLabel(choice), Icon: ADD_ICONS[choice], iconColor: getAddIconColor(choice), onSelect: () => onAdd(choice),
});

const listToolItems = (builder: ItemBuilder, isAllowed: (choice: AddChoice) => boolean): NodeMenuItem[] => TOOL_SECTIONS.flatMap(({ headingKey, choices }) => {
  const heading = headingKey && builder.t(headingKey);
  return choices.filter(isAllowed).map((choice, index) => ({ ...toItem(choice, builder), section: heading, ...(index === 0 ? { startsGroup: true, heading } : {}) }));
});

export const getToolItems = (t: Translate, onAdd: (choice: AddChoice) => void): NodeMenuItem[] => {
  const builder: ItemBuilder = { t, onAdd, getLabel: choice => t(getAddLabelKey(choice)) };
  return [toItem('aiText', builder), ...listToolItems(builder, () => true)];
};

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
  const builder: ItemBuilder = { t, onAdd, getLabel };
  const isAllowed = (choice: AddChoice) => fitsFilter(choice, filter, models);
  const makers: AddChoice[] = ['image', 'video', 'text', 'aiText', 'media', ...(models.hasGoogle ? [GOOGLE_PICKER_ID] as const : [])];
  const items = [...makers.filter(isAllowed).map(choice => toItem(choice, builder)), ...listToolItems(builder, isAllowed)];
  const workflows: NodeMenuItem = { id: 'workflows', label: t('nodes.workflows.title'), Icon: WorkflowsIcon, startsGroup: true, onSelect: onOpenWorkflows };
  return <NodeMenuList anchor={anchor} label={t('nodes.add.button')} items={filter ? items : [...items, workflows]} emptyText={t('nodes.add.none')} onClose={onClose} />;
};
