import { bool, int, obj, opt, str } from '@earendil-works/pi-schema';
import { getClipDuration } from '../../mediaPosition';
import {
  createDefaultStemSettings,
  isStemPromptRequired,
  SAM_AUDIO_ACCELERATIONS,
  SAM_AUDIO_CANDIDATE_RANGE,
  SEED_AUDIO_15_MAX_DURATION_SECONDS,
  SEED_AUDIO_15_MAX_PROMPT_CHARS,
  SEED_AUDIO_15_MIN_DURATION_SECONDS,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
  SEED_AUDIO_SAMPLE_RATES,
  STEM_OUTPUT_FORMATS,
  type SamAudioAcceleration,
  type SeedAudioSampleRate,
  type StemOutputFormat,
  type StemSeparationSettings,
} from '../../stemSeparationConfig';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle } from './editTools';
import { literals } from './nodeToolParts';
import { assertKnownIds } from './paidRun';

const findSeparableItem = (host: CanvasAgentHost, id: string) => {
  assertKnownIds(host, [id]);
  const item = host.getSnapshot().items.find(candidate => candidate.id === id);
  if (!item || (item.mediaType !== 'audio' && item.mediaType !== 'video')) {
    throw new AgentToolError('not_separable', 'Only audio and video items can be separated into stems.', { id });
  }
  return item;
};

export const separateStemsTool = defineTool({
  name: 'separate_stems',
  toolClass: 'paid',
  description: 'Separate an audio or video item into multiple audio stems placed on the canvas. Video inputs have their audio extracted automatically. Seed Audio 1.5 splits into multiple labeled stems (vocals, sound effects, background music, or speakers) in one call with an optional prompt. SAM Audio isolates one prompted target sound and returns target plus residual (prompt required). This costs money and asks the user first.',
  parameters: obj({
    id: str({ maxLength: 128, description: 'Audio or video item id from list_items.' }),
    modelId: opt(str({ maxLength: 160, description: 'Stem separation model id (defaults to Seed Audio 1.5; pass SAM Audio id to isolate one target sound plus residual).' })),
    prompt: opt(str({ maxLength: SEED_AUDIO_15_MAX_PROMPT_CHARS, description: 'Optional for Seed Audio 1.5; required for SAM Audio (describe the sound to isolate).' })),
    outputFormat: opt(literals(STEM_OUTPUT_FORMATS)),
    sampleRate: opt(literals(SEED_AUDIO_SAMPLE_RATES, 'Seed Audio 1.5 output sample rate in Hz, or auto.')),
    acceleration: opt(literals(SAM_AUDIO_ACCELERATIONS, 'SAM Audio speed vs quality preset.')),
    rerankingCandidates: opt(int({ minimum: SAM_AUDIO_CANDIDATE_RANGE.min, maximum: SAM_AUDIO_CANDIDATE_RANGE.max, description: 'SAM Audio candidate count (1-7). Higher improves quality and increases cost.' })),
    predictSpans: opt(bool({ description: 'SAM Audio: automatically predict temporal spans where the target sound occurs.' })),
  }),
  run: async ({ id, modelId, prompt, outputFormat, sampleRate, acceleration, rerankingCandidates, predictSpans }, { host, signal, requestApproval }) => {
    assertCanvasIdle(host);
    const item = findSeparableItem(host, id);
    const resolvedModelId = modelId === undefined ? SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID : host.resolveStemModelId(modelId);
    if (!resolvedModelId) {
      throw new AgentToolError('unknown_model', 'That model id is not offered for stem separation.', {
        modelId,
        allowed: host.listStemModels(),
      });
    }
    const base = createDefaultStemSettings(resolvedModelId);
    const cleanPrompt = (prompt ?? '').trim();
    const ignoredSettings: string[] = [];
    if (resolvedModelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
      if (acceleration !== undefined) ignoredSettings.push('acceleration');
      if (rerankingCandidates !== undefined) ignoredSettings.push('rerankingCandidates');
      if (predictSpans !== undefined) ignoredSettings.push('predictSpans');
    } else if (sampleRate !== undefined) {
      ignoredSettings.push('sampleRate');
    }
    const settings: StemSeparationSettings = {
      ...base,
      prompt: cleanPrompt,
      outputFormat: (outputFormat ?? base.outputFormat) as StemOutputFormat,
      ...(resolvedModelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
        ? { sampleRate: (sampleRate ?? base.sampleRate) as SeedAudioSampleRate }
        : {
            acceleration: (acceleration ?? base.acceleration) as SamAudioAcceleration,
            rerankingCandidates: rerankingCandidates ?? base.rerankingCandidates,
            predictSpans: predictSpans ?? base.predictSpans,
          }),
    };
    if (isStemPromptRequired(settings.modelId) && !cleanPrompt) {
      throw new AgentToolError('prompt_required', 'Describe the sound to isolate in prompt when using this model.', { id, modelId: modelId ?? resolvedModelId });
    }
    const duration = getClipDuration(item);
    if (
      settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
      && duration !== undefined
      && (duration < SEED_AUDIO_15_MIN_DURATION_SECONDS || duration > SEED_AUDIO_15_MAX_DURATION_SECONDS)
    ) {
      throw new AgentToolError(
        'stem_duration_range',
        `This model accepts audio from ${SEED_AUDIO_15_MIN_DURATION_SECONDS} to ${SEED_AUDIO_15_MAX_DURATION_SECONDS} seconds.`,
        { id, durationSeconds: Math.round(duration * 10) / 10, min: SEED_AUDIO_15_MIN_DURATION_SECONDS, max: SEED_AUDIO_15_MAX_DURATION_SECONDS },
      );
    }

    const fingerprint = () => JSON.stringify({ id, items: host.getItemsSignature([id]), settings, prompt: cleanPrompt });
    const before = fingerprint();
    const { modelLabel, details } = host.describeStemSeparation(id, settings, cleanPrompt);
    const decision = await requestApproval({
      tool: 'separate_stems',
      toolClass: 'paid',
      modelLabel,
      prompt: cleanPrompt || undefined,
      inputIds: [id],
      details,
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') {
      return { result: { denied: true, message: 'The user declined this request. Do not retry unless they ask again.' }, denied: true };
    }
    if (fingerprint() !== before) {
      throw new AgentToolError('inputs_changed', 'The item changed while waiting for approval. Prepare the request again.');
    }

    try {
      const outcome = await host.separateStems(id, { settings, prompt: cleanPrompt, signal });
      const mediaIds = outcome.stems.map(stem => stem.id);
      return {
        result: {
          status: 'separated',
          sourceId: id,
          modelLabel,
          mediaIds,
          stems: outcome.stems,
          ...(ignoredSettings.length > 0 ? { ignoredSettings } : {}),
        },
        card: { kind: 'media', mediaIds, mediaType: 'audio', modelLabel },
      };
    } catch (error) {
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
      throw new AgentToolError('stem_separation_failed', error instanceof Error ? error.message : String(error), { id });
    }
  },
});
