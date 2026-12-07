import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ApiProviderId, CanvasImage, FalQueueJob } from '../types';
import type { PromptBarControl, PromptBarControlOption } from '../components/promptBarControls';
import { englishMessage, renderUiMessage } from '../localization/uiMessage';
import { applyModelPickerChoice, type ModelPickerTarget } from '../services/seedanceVideoPicker';
import type { AgentMode, AgentOption, AgentSettingsControl, CanvasAgentHost, CanvasAgentSnapshot } from '../services/canvasAgent/types';
import type { useFalSettings } from './useFalSettings';
import type { useSelectionState } from './useSelectionState';

const RENDER_WAIT_MS = 150;

type AgentFalSettings = ModelPickerTarget & Pick<ReturnType<typeof useFalSettings>, 'falImageModelId' | 'falVideoModelId' | 'isVideoMode'>;
type AgentSelection = Pick<ReturnType<typeof useSelectionState>,
  'selectedImageIds' | 'primaryImageId' | 'referenceImageIds' | 'referenceVideoIds' | 'referenceAudioIds'
  | 'videoLastFrameImageId' | 'elementImageIds' | 'sourceVideoId' | 'sourceAudioId' | 'replaceCanvasSelection'>;

export type CanvasAgentHostInput = {
  getCanvasDocument: () => { version: number; images: readonly CanvasImage[] };
  prompt: string;
  setPrompt: (text: string) => void;
  apiProvider: ApiProviderId;
  fal: AgentFalSettings;
  selection: AgentSelection;
  falJobs: readonly FalQueueJob[];
  selectedModelId: string;
  modelControls: ReadonlyArray<PromptBarControl>;
  getModelOptions: (mode: AgentMode) => ReadonlyArray<PromptBarControlOption>;
  onModeChange: (mode: AgentMode) => void;
};

type SelectControl = Extract<PromptBarControl, { options: unknown }>;

const isSelectControl = (control: PromptBarControl): control is SelectControl => control.kind === undefined || control.kind === 'select';

export const toAgentOption = (option: PromptBarControlOption): AgentOption => ({
  value: option.value,
  label: option.labelKey ? englishMessage(option.labelKey) : option.label,
  ...(option.disabled ? { disabled: true as const } : {}),
});

export const describeSettingsControls = (controls: ReadonlyArray<PromptBarControl>): AgentSettingsControl[] => controls
  .filter(isSelectControl)
  .map(control => ({
    id: control.id,
    label: renderUiMessage(control.prefixLabel ?? control.ariaLabel, englishMessage),
    value: control.value,
    options: control.options.map(toAgentOption),
    disabled: control.disabled,
  }));

export const buildCanvasAgentSnapshot = (input: CanvasAgentHostInput): CanvasAgentSnapshot => {
  const { getCanvasDocument, prompt, apiProvider, fal, selection, falJobs } = input;
  const document = getCanvasDocument();
  return {
    documentVersion: document.version,
    items: document.images,
    prompt,
    provider: apiProvider,
    mode: apiProvider === 'fal' && fal.isVideoMode ? 'video' : 'image',
    imageModelId: fal.falImageModelId,
    videoModelId: fal.falVideoModelId,
    selectedModelId: input.selectedModelId,
    settings: describeSettingsControls(input.modelControls),
    selection: {
      selectedIds: [...selection.selectedImageIds],
      primaryId: selection.primaryImageId,
      referenceIds: [...selection.referenceImageIds, ...selection.referenceVideoIds, ...selection.referenceAudioIds],
      tailFrameId: selection.videoLastFrameImageId,
      elementIds: [...selection.elementImageIds],
      sourceVideoId: selection.sourceVideoId,
      sourceAudioId: selection.sourceAudioId,
    },
    jobs: falJobs,
  };
};

export const useCanvasAgentHost = (input: CanvasAgentHostInput): CanvasAgentHost => {
  const latest = useRef(input);
  const renderWaiters = useRef<Array<() => void>>([]);
  useLayoutEffect(() => {
    latest.current = input;
    const waiters = renderWaiters.current;
    renderWaiters.current = [];
    waiters.forEach(resolve => resolve());
  });
  return useMemo<CanvasAgentHost>(() => ({
    getSnapshot: () => buildCanvasAgentSnapshot(latest.current),
    getModelOptions: mode => latest.current.getModelOptions(mode).map(toAgentOption),
    setPrompt: text => latest.current.setPrompt(text),
    select: ids => latest.current.selection.replaceCanvasSelection(ids),
    setMode: mode => latest.current.onModeChange(mode),
    setModel: modelId => applyModelPickerChoice(latest.current.fal, modelId),
    setControl: (controlId, value) => {
      const control = latest.current.modelControls.find(candidate => candidate.id === controlId);
      if (!control || !isSelectControl(control) || control.disabled) return false;
      control.onChange(value);
      return true;
    },
    waitForRender: () => new Promise<void>(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      renderWaiters.current.push(finish);
      setTimeout(finish, RENDER_WAIT_MS);
    }),
  }), []);
};
