import type { FalJobStatus, GenerationInputs, Seedance2OutputFormat } from '../../types';
import { completeFalKlingV45Draft } from '../fal/klingV45Draft';
import { completeFalSeedanceDraft } from '../fal/seedance25Draft';
import { isKlingV45VideoModel } from '../klingV45Config';
import { renderVolcengineDraft } from '../volcengineService';
import {
  formatSeedanceFinalResolution,
  SEEDANCE_FINAL_RESOLUTIONS,
  type SeedanceDraft,
  type SeedanceDraftProvider,
  type SeedanceFinalResolution,
} from './draft';

export type SeedanceDraftRenderCommand =
  | { kind: 'finalize'; draft: SeedanceDraft; resolution: SeedanceFinalResolution; generation: GenerationInputs }
  | { kind: 'resume'; requestId: string }
  | { kind: 'recover'; draft: SeedanceDraft; resolution: SeedanceFinalResolution; requestId: string };

export type SeedanceDraftQueueUpdate = {
  status: FalJobStatus;
  requestId?: string;
  logs?: string[];
};

export type SeedanceDraftRenderOptions = {
  abortSignal?: AbortSignal;
  onBeforeSubmit?: () => void;
  onQueueUpdate?: (update: SeedanceDraftQueueUpdate) => void;
};

export type SeedanceDraftRenderResult = {
  videoUrl: string;
  requestId?: string;
  lastFrameUrl?: string;
};

export type SeedanceDraftFinalizer = {
  providerLabel: string;
  fileNamePrefix: string;
  resolutions: readonly SeedanceFinalResolution[];
  finalModelLabel: (resolution: SeedanceFinalResolution) => string;
  render: (command: SeedanceDraftRenderCommand, options: SeedanceDraftRenderOptions) => Promise<SeedanceDraftRenderResult>;
  outputFormat: (generation: GenerationInputs) => Seedance2OutputFormat;
  hasAudio: (generation: GenerationInputs) => boolean | undefined;
  returnsLastFrame: (generation: GenerationInputs) => boolean;
  withFinalOptions: (generation: GenerationInputs, resolution: SeedanceFinalResolution) => GenerationInputs;
};

const KLING_V45_FINAL_RESOLUTIONS: readonly SeedanceFinalResolution[] = ['1080p'];

const volcengineFinalizer: SeedanceDraftFinalizer = {
  providerLabel: 'Ark',
  fileNamePrefix: 'seedance-final',
  resolutions: SEEDANCE_FINAL_RESOLUTIONS,
  finalModelLabel: resolution => `Seedance 2.5 (VE) Final · ${formatSeedanceFinalResolution(resolution)}`,
  render: (command, options) => {
    if (command.kind === 'resume') return renderVolcengineDraft({ kind: 'resume', requestId: command.requestId }, options);
    if (command.kind === 'recover') {
      return renderVolcengineDraft({ kind: 'resume', requestId: command.requestId, draftTaskId: command.draft.requestId, resolution: command.resolution }, options);
    }
    const volcengineOptions = command.generation.volcengineOptions;
    const arkSettings = volcengineOptions?.seedanceArkSettings;
    return renderVolcengineDraft({
      kind: 'finalize',
      draftTaskId: command.draft.requestId,
      resolution: command.resolution,
      outputFormat: volcengineOptions?.seedance2OutputFormat ?? 'mp4',
      returnLastFrame: arkSettings?.returnLastFrame,
      watermark: arkSettings?.watermark,
      priority: arkSettings?.priority,
    }, options);
  },
  outputFormat: generation => generation.volcengineOptions?.seedance2OutputFormat ?? 'mp4',
  hasAudio: generation => generation.volcengineOptions?.seedance2GenerateAudio,
  returnsLastFrame: generation => generation.volcengineOptions?.seedanceArkSettings?.returnLastFrame === true,
  withFinalOptions: (generation, resolution) => ({
    ...generation,
    volcengineOptions: {
      ...generation.volcengineOptions,
      seedance2Resolution: resolution,
      seedanceArkSettings: { ...generation.volcengineOptions?.seedanceArkSettings, draft: undefined },
    },
  }),
};

const falFinalizer: SeedanceDraftFinalizer = {
  providerLabel: 'fal',
  fileNamePrefix: 'seedance-final',
  resolutions: SEEDANCE_FINAL_RESOLUTIONS,
  finalModelLabel: resolution => `Seedance 2.5 (FAL) Final · ${formatSeedanceFinalResolution(resolution)}`,
  render: (command, options) => completeFalSeedanceDraft(
    command.kind === 'finalize'
      ? { kind: 'finalize', draftId: command.draft.requestId, resolution: command.resolution }
      : { kind: 'resume', requestId: command.requestId },
    options,
  ),
  outputFormat: () => 'mp4',
  hasAudio: generation => generation.falOptions?.seedance25GenerateAudio,
  returnsLastFrame: () => false,
  withFinalOptions: (generation, resolution) => ({
    ...generation,
    falOptions: generation.falOptions && { ...generation.falOptions, seedance25Resolution: resolution, seedance25Draft: false },
  }),
};

const klingV45FalFinalizer: SeedanceDraftFinalizer = {
  providerLabel: 'fal',
  fileNamePrefix: 'kling-v45-final',
  resolutions: KLING_V45_FINAL_RESOLUTIONS,
  finalModelLabel: resolution => `Kling 4.5 Preview Final · ${formatSeedanceFinalResolution(resolution)}`,
  render: (command, options) => completeFalKlingV45Draft(
    command.kind === 'finalize'
      ? { kind: 'finalize', draftId: command.draft.requestId }
      : { kind: 'resume', requestId: command.requestId },
    options,
  ),
  outputFormat: () => 'mp4',
  hasAudio: () => true,
  returnsLastFrame: () => false,
  withFinalOptions: generation => ({
    ...generation,
    falOptions: generation.falOptions && { ...generation.falOptions, klingV45Resolution: '1080p' },
  }),
};

const SEEDANCE_DRAFT_FINALIZERS: Record<SeedanceDraftProvider, SeedanceDraftFinalizer> = {
  volcengine: volcengineFinalizer,
  fal: falFinalizer,
};

export const getSeedanceDraftFinalizer = (provider: SeedanceDraftProvider, modelId?: string): SeedanceDraftFinalizer =>
  provider === 'fal' && isKlingV45VideoModel(modelId)
    ? klingV45FalFinalizer
    : SEEDANCE_DRAFT_FINALIZERS[provider];

export const getDraftFinalResolutions = (provider: SeedanceDraftProvider, modelId?: string): readonly SeedanceFinalResolution[] =>
  getSeedanceDraftFinalizer(provider, modelId).resolutions;
