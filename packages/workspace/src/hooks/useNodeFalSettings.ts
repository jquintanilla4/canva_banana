import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FalModelMode } from '../services/modelConfig';
import { readGenerationOptions, wrapPromptBarHandlers } from '../services/nodeGraph/falSettingsOptions';
import { buildNodeControlsInput } from '../services/nodeGraph/nodeControls';
import { getRecipeProvider } from '../services/nodeGraph/providerInput';
import { getRecipeSelectorModelId } from '../services/nodeGraph/recipeModel';
import { buildRecipeGeneration, completeRecipeOptions, pickCarriedOptions, type RecipeInputIds } from '../services/nodeGraph/recipeOptions';
import { stableJson } from '../services/nodeGraph/recipeSignature';
import type { NodeRecipe } from '../services/nodeGraph/types';
import type { PromptBarControlsInput } from '../services/promptBarConfig';
import { applyModelPickerChoice } from '../services/seedanceVideoPicker';
import type { ImageDimensions } from '../types';
import { useFalSettings, type UseFalSettingsResult } from './useFalSettings';
import { useFlux3PromptState } from './useFlux3PromptState';

export const NODE_SETTINGS_WRITE_DELAY_MS = 150;

const NO_IDS: readonly string[] = [];

export type UseNodeFalSettingsArgs = {
  recipe: NodeRecipe;
  prompt: string;
  ids: RecipeInputIds;
  onChange: (recipe: NodeRecipe) => void;
  tokenHubSeedanceEnabled?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  isLoading?: boolean;
};

export type UseNodeFalSettingsResult = {
  fal: UseFalSettingsResult;
  controlsInput: PromptBarControlsInput | null;
  isReady: boolean;
  selectModel: (pickerId: string) => void;
  selectMode: (mode: FalModelMode) => void;
  flush: () => void;
};

const keyOf = ({ provider, modelId, modelMode, options }: NodeRecipe): string => stableJson({ provider, modelId, modelMode, options });

export const useNodeFalSettings = ({
  recipe,
  prompt,
  ids,
  onChange,
  tokenHubSeedanceEnabled,
  ideogram46SourceDimensions,
  isLoading = false,
}: UseNodeFalSettingsArgs): UseNodeFalSettingsResult => {
  const fal = useFalSettings({ apiProvider: 'fal' });
  const hasControls = getRecipeSelectorModelId(recipe) !== undefined;
  const completed = useMemo(
    () => (hasControls ? { ...recipe, options: completeRecipeOptions(recipe, { prompt, ids }) } : recipe),
    [hasControls, ids, prompt, recipe],
  );
  const recipeKey = useMemo(() => keyOf(recipe), [recipe]);
  const completedKey = useMemo(() => keyOf(completed), [completed]);
  const latest = useRef({ completed, fal, ids, onChange, prompt, recipe });
  const synced = useRef<{ recipeKey: string; completedKey: string } | null>(null);
  const pendingWrite = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [editCount, setEditCount] = useState(0);

  useLayoutEffect(() => {
    latest.current = { completed, fal, ids, onChange, prompt, recipe };
  });

  const hydrate = useCallback((target: NodeRecipe) => {
    const { fal: settings, ids: inputIds, prompt: text } = latest.current;
    settings.applyGenerationSettings(buildRecipeGeneration(target, { prompt: text, ids: inputIds }));
    settings.handleIdeogram46ContextWindowBoxChange(target.options.ideogram46ContextWindowBox);
    if (target.options.aspectRatioSelection) settings.setFalAspectRatioSelection(target.options.aspectRatioSelection);
  }, []);

  const write = useCallback(() => {
    pendingWrite.current = null;
    const { fal: settings, ids: inputIds, onChange: commit, prompt: text, recipe: current } = latest.current;
    const shown: NodeRecipe = {
      ...current,
      provider: getRecipeProvider({ provider: 'fal', modelId: settings.falModelId }),
      modelId: settings.falModelId,
      modelMode: settings.falModelMode,
      options: { ...pickCarriedOptions(current.options), ...readGenerationOptions(settings) },
    };
    const next = { ...shown, options: completeRecipeOptions(shown, { prompt: text, ids: inputIds }) };
    const nextKey = keyOf(next);
    const isChanged = nextKey !== keyOf(latest.current.completed);
    synced.current = { recipeKey: isChanged ? nextKey : keyOf(current), completedKey: nextKey };
    if (nextKey !== keyOf(shown)) hydrate(next);
    setIsReady(true);
    if (isChanged) commit(next);
  }, [hydrate]);

  const cancel = useCallback(() => {
    if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
    pendingWrite.current = null;
  }, []);

  const flush = useCallback(() => {
    if (pendingWrite.current === null) return;
    cancel();
    write();
  }, [cancel, write]);

  const markEdited = useCallback(() => setEditCount(count => count + 1), []);

  useEffect(() => {
    if (editCount === 0) return;
    cancel();
    pendingWrite.current = setTimeout(write, NODE_SETTINGS_WRITE_DELAY_MS);
  }, [cancel, editCount, write]);

  useEffect(() => {
    const previous = synced.current;
    const isOwnEditPending = pendingWrite.current !== null && previous?.recipeKey === recipeKey;
    if (!hasControls || previous?.completedKey === completedKey || isOwnEditPending) {
      if (previous && !isOwnEditPending) synced.current = { recipeKey, completedKey };
      return;
    }
    cancel();
    synced.current = { recipeKey, completedKey };
    hydrate(latest.current.completed);
    setIsReady(true);
  }, [cancel, completedKey, hasControls, hydrate, recipeKey]);

  useEffect(() => flush, [flush]);

  const flux3 = useFlux3PromptState({
    settings: fal,
    prompt,
    primaryImageId: ids.primaryImageId ?? null,
    lastFrameImageId: ids.videoLastFrameImageId ?? null,
    referenceImageIds: ids.referenceImageIds ?? NO_IDS,
    sourceVideoId: ids.sourceVideoId ?? null,
  });

  const selectModel = useCallback((pickerId: string) => {
    markEdited();
    applyModelPickerChoice(latest.current.fal, pickerId);
  }, [markEdited]);

  const selectMode = useCallback((mode: FalModelMode) => {
    markEdited();
    latest.current.fal.handleModelModeChange(mode);
  }, [markEdited]);

  const controlsInput = useMemo(() => (hasControls && isReady ? wrapPromptBarHandlers(buildNodeControlsInput(
    { recipe, prompt, ids, tokenHubSeedanceEnabled, ideogram46SourceDimensions, isLoading }, fal, {
      keyframeError: flux3.keyframeError ?? undefined,
      onFlux3DurationChange: flux3.handleDurationChange,
      onFlux3KeyframeTimingChange: flux3.handleKeyframeTimingChange,
    },
  ), markEdited) : null), [
    fal, flux3.handleDurationChange, flux3.handleKeyframeTimingChange, flux3.keyframeError, hasControls, ideogram46SourceDimensions, ids, isLoading, isReady,
    markEdited, prompt, recipe, tokenHubSeedanceEnabled,
  ]);

  return { fal, controlsInput, isReady, selectModel, selectMode, flush };
};
