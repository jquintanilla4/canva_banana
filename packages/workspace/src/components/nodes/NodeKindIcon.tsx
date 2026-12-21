import type { MessageKey } from '../../../../localization/index.mjs';
import {
  AiTextNodeIcon, AudioNodeIcon, AutoDownloadNodeIcon, CaptureFrameNodeIcon, CropNodeIcon, EmptySlotNodeIcon, ExtractAudioNodeIcon, GenerateImageNodeIcon,
  GenerateVideoNodeIcon, LayerizeNodeIcon, PictureNodeIcon, RemoveBackgroundNodeIcon, ResizeNodeIcon, RotateNodeIcon, SeparateStemsNodeIcon, SvgNodeIcon, TextNodeIcon, TranscribeNodeIcon,
  TrimNodeIcon, UpscaleNodeIcon, VideoNodeIcon,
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
  'nodes.kind.crop': CropNodeIcon,
  'nodes.kind.resize': ResizeNodeIcon,
  'nodes.kind.rotate': RotateNodeIcon,
  'nodes.kind.captureFrame': CaptureFrameNodeIcon,
  'nodes.kind.trim': TrimNodeIcon,
  'nodes.kind.extractAudio': ExtractAudioNodeIcon,
  'nodes.kind.separateStems': SeparateStemsNodeIcon,
  'nodes.kind.transcribe': TranscribeNodeIcon,
};

export const NodeKindIcon = ({ kind, className, color }: { kind: MessageKey; className?: string; color?: string }) => {
  const Icon = KIND_ICONS[kind] ?? PictureNodeIcon;
  return <Icon className={className} color={color} aria-hidden="true" />;
};
