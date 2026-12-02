import type { FalJobStatus, GenerationInputs, Seedance2OutputFormat } from '../../types';
import { completeFalSeedanceDraft } from '../fal/seedance25Draft';
import { renderVolcengineDraft } from '../volcengineService';
import { formatSeedanceFinalResolution, type SeedanceDraft, type SeedanceDraftProvider, type SeedanceFinalResolution } from './draft';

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
  taskIdLabel: string;
  finalModelLabel: (resolution: SeedanceFinalResolution) => string;
  render: (command: SeedanceDraftRenderCommand, options: SeedanceDraftRenderOptions) => Promise<SeedanceDraftRenderResult>;
  outputFormat: (generation: GenerationInputs) => Seedance2OutputFormat;
  hasAudio: (generation: GenerationInputs) => boolean | undefined;
  returnsLastFrame: (generation: GenerationInputs) => boolean;
  withFinalOptions: (generation: GenerationInputs, resolution: SeedanceFinalResolution) => GenerationInputs;
};

const volcengineFinalizer: SeedanceDraftFinalizer = {
  providerLabel: 'Ark',
  taskIdLabel: 'Ark final video task ID',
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
  taskIdLabel: 'fal final video request ID',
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

const SEEDANCE_DRAFT_FINALIZERS: Record<SeedanceDraftProvider, SeedanceDraftFinalizer> = {
  volcengine: volcengineFinalizer,
  fal: falFinalizer,
};

export const getSeedanceDraftFinalizer = (provider: SeedanceDraftProvider): SeedanceDraftFinalizer =>
  SEEDANCE_DRAFT_FINALIZERS[provider];
