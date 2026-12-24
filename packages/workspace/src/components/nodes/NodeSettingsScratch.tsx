import { forwardRef, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { useNodeFalSettings } from '../../hooks/useNodeFalSettings';
import { expandSettingControls, type SettingControl } from '../../services/canvasAgent/settingControls';
import type { RecipeInputIds } from '../../services/nodeGraph/recipeOptions';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import type { FalModelMode } from '../../services/modelConfig';
import type { ImageDimensions } from '../../types';

export type NodeSettingsRequest = {
  recipe: NodeRecipe;
  prompt: string;
  ids: RecipeInputIds;
  tokenHubSeedanceEnabled?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
};

type NodeSettingsScratchInstance = {
  isReady: () => boolean;
  readControls: () => SettingControl[];
  readRecipe: () => NodeRecipe;
  selectModel: (pickerId: string) => void;
  selectMode: (mode: FalModelMode) => void;
};

export type NodeSettingsScratchHandle = {
  open: (request: NodeSettingsRequest) => void;
  close: () => void;
  current: () => NodeSettingsScratchInstance | null;
};

const ScratchInstance = ({ request, handle }: { request: NodeSettingsRequest; handle: Ref<NodeSettingsScratchInstance> }) => {
  const [recipe, setRecipe] = useState(request.recipe);
  const written = useRef(request.recipe);
  const { prompt, ids, tokenHubSeedanceEnabled, ideogram46SourceDimensions } = request;
  const { controlsInput, flush, isReady, selectMode, selectModel } = useNodeFalSettings({
    recipe,
    prompt,
    ids,
    tokenHubSeedanceEnabled,
    ideogram46SourceDimensions,
    onChange: next => {
      written.current = next;
      setRecipe(next);
    },
  });
  const controls = useMemo(() => (controlsInput ? buildPromptBarModelControls(controlsInput) ?? [] : []), [controlsInput]);

  useImperativeHandle(handle, () => ({
    isReady: () => isReady,
    readControls: () => expandSettingControls(controls),
    readRecipe: () => {
      flush();
      return written.current;
    },
    selectMode,
    selectModel,
  }), [controls, flush, isReady, selectMode, selectModel]);

  return null;
};

export const NodeSettingsScratch = forwardRef<NodeSettingsScratchHandle>(function NodeSettingsScratch(_props, ref) {
  const [session, setSession] = useState<{ id: number; request: NodeSettingsRequest } | null>(null);
  const instance = useRef<NodeSettingsScratchInstance>(null);

  useImperativeHandle(ref, () => ({
    open: request => setSession(previous => ({ id: (previous?.id ?? 0) + 1, request })),
    close: () => setSession(null),
    current: () => instance.current,
  }), []);

  return session ? <ScratchInstance key={session.id} request={session.request} handle={instance} /> : null;
});
