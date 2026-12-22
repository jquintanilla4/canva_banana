export const SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID = 'bytedance/seed-audio-1.5/stem-separation';
export const SAM_AUDIO_SEPARATE_MODEL_ID = 'fal-ai/sam-audio/separate';

export type StemSeparationModelId =
  | typeof SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
  | typeof SAM_AUDIO_SEPARATE_MODEL_ID;

export const STEM_SEPARATION_MODELS = [
  { value: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, label: 'Seed Audio 1.5' },
  { value: SAM_AUDIO_SEPARATE_MODEL_ID, label: 'SAM Audio' },
] as const;

export const STEM_OUTPUT_FORMATS = ['mp3', 'wav'] as const;
export type StemOutputFormat = typeof STEM_OUTPUT_FORMATS[number];

export const SEED_AUDIO_SAMPLE_RATES = ['auto', '8000', '16000', '24000', '32000', '44100', '48000'] as const;
export type SeedAudioSampleRate = typeof SEED_AUDIO_SAMPLE_RATES[number];

export const SAM_AUDIO_ACCELERATIONS = ['fast', 'balanced', 'quality'] as const;
export type SamAudioAcceleration = typeof SAM_AUDIO_ACCELERATIONS[number];

export type StemSeparationSettings = {
  modelId: StemSeparationModelId;
  prompt: string;
  outputFormat: StemOutputFormat;
  sampleRate: SeedAudioSampleRate;
  acceleration: SamAudioAcceleration;
  rerankingCandidates: number;
  predictSpans: boolean;
};
