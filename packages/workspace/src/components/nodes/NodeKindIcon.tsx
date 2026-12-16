import type { MessageKey } from '../../../../localization/index.mjs';
import {
  AiTextNodeIcon, AudioNodeIcon, AutoDownloadNodeIcon, EmptySlotNodeIcon, GenerateImageNodeIcon, GenerateVideoNodeIcon, LayerizeNodeIcon,
  PictureNodeIcon, RemoveBackgroundNodeIcon, SvgNodeIcon, TextNodeIcon, UpscaleNodeIcon, VideoNodeIcon,
} from '../Icons';

const KIND_ICONS: Partial<Record<MessageKey, typeof PictureNodeIcon>> = {
  'nodes.kind.picture': PictureNodeIcon,
  'nodes.kind.frame': PictureNodeIcon,
  'nodes.kind.svg': SvgNodeIcon,
  'nodes.kind.video': VideoNodeIcon,
  'nodes.kind.audio': AudioNodeIcon,
  'nodes.kind.emptySlot': EmptySlotNodeIcon,
  'nodes.kind.text': TextNodeIcon,
  'nodes.kind.aiText': AiTextNodeIcon,
  'nodes.kind.autoDownload': AutoDownloadNodeIcon,
  'nodes.kind.generateImage': GenerateImageNodeIcon,
  'nodes.kind.generateVideo': GenerateVideoNodeIcon,
  'nodes.kind.upscale': UpscaleNodeIcon,
  'nodes.kind.removeBackground': RemoveBackgroundNodeIcon,
  'nodes.kind.layerize': LayerizeNodeIcon,
};

export const NodeKindIcon = ({ kind, className, color }: { kind: MessageKey; className?: string; color?: string }) => {
  const Icon = KIND_ICONS[kind] ?? PictureNodeIcon;
  return <Icon className={className} color={color} aria-hidden="true" />;
};
