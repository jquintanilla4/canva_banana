import type { CanvasImage } from '../types';
import type { AgentMode, AgentOption, AgentSettingsControl, CanvasAgentHost, CanvasAgentSnapshot } from '../services/canvasAgent/types';

export type FakeAgentHostState = Omit<CanvasAgentSnapshot, 'settings'> & {
  settingsByModel: Record<string, AgentSettingsControl[]>;
  modelOptions: Record<AgentMode, AgentOption[]>;
};

export const fakeCanvasItem = (id: string, extra: Partial<CanvasImage> & { prompt?: string } = {}): CanvasImage => {
  const { prompt, ...rest } = extra;
  return {
    id,
    src: `blob:${id}`,
    x: 0,
    y: 0,
    width: 512,
    height: 512,
    mediaType: 'image',
    metadata: { source: 'generated', ...(prompt ? { prompt } : {}) },
    ...rest,
  } as unknown as CanvasImage;
};

const aspectRatioControl = (value = 'default'): AgentSettingsControl => ({
  id: 'aspect-ratio-select',
  label: 'Aspect Ratio',
  value,
  options: [
    { value: 'default', label: 'Auto' },
    { value: '1:1', label: '1:1' },
    { value: '16:9', label: '16:9' },
  ],
  disabled: false,
});

const durationControl = (value = '6'): AgentSettingsControl => ({
  id: 'video-duration-select',
  label: 'Duration',
  value,
  options: [{ value: '6', label: '6s' }, { value: '10', label: '10s' }],
  disabled: false,
});

export const createFakeAgentHost = (overrides: Partial<FakeAgentHostState> = {}) => {
  const state: FakeAgentHostState = {
    documentVersion: 1,
    items: [],
    prompt: 'A cinematic product shot',
    provider: 'fal',
    mode: 'image',
    imageModelId: 'image-model-a',
    videoModelId: 'video-model-a',
    selectedModelId: 'image-model-a',
    selection: { selectedIds: [], primaryId: null, referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null },
    jobs: [],
    settingsByModel: {
      'image-model-a': [aspectRatioControl()],
      'image-model-b': [aspectRatioControl()],
      'video-model-a': [durationControl()],
    },
    modelOptions: {
      image: [{ value: 'image-model-a', label: 'Image A' }, { value: 'image-model-b', label: 'Image B' }],
      video: [{ value: 'video-model-a', label: 'Video A' }],
    },
    ...overrides,
  };
  const activeModel = () => (state.mode === 'video' ? state.videoModelId : state.imageModelId);
  const host: CanvasAgentHost = {
    getSnapshot: () => ({ ...state, selectedModelId: activeModel(), settings: state.settingsByModel[activeModel()] ?? [] }),
    getModelOptions: mode => state.modelOptions[mode],
    setPrompt: text => { state.prompt = text; },
    select: ids => {
      state.selection = { ...state.selection, selectedIds: [...ids], primaryId: ids[0] ?? null };
    },
    setMode: mode => { state.mode = mode; },
    setModel: modelId => {
      if (state.modelOptions.video.some(option => option.value === modelId)) {
        state.mode = 'video';
        state.videoModelId = modelId;
      } else {
        state.mode = 'image';
        state.imageModelId = modelId;
      }
    },
    setControl: (controlId, value) => {
      const control = (state.settingsByModel[activeModel()] ?? []).find(candidate => candidate.id === controlId);
      if (!control || control.disabled) return false;
      control.value = value;
      return true;
    },
    waitForRender: async () => {},
  };
  return { host, state };
};
