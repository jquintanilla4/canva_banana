import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyStoredControlEdit, ASPECT_RATIO_EDIT, buildNodeModelControls, buildStoredControlsInput, type NodeControlsContext, type StoredControlEdit } from '../services/nodeGraph/nodeControls';
import type { UseNodeFalSettingsResult } from './useNodeFalSettings';

const PICK_MODEL = 'pickModel';

type NodeSettingControlsArgs = {
  context: NodeControlsContext;
  isEdited: boolean;
  onEditStart: () => void;
  onAspectRatioChange: (value: string) => void;
};

export function useNodeSettingControls({ context, isEdited, onEditStart, onAspectRatioChange }: NodeSettingControlsArgs) {
  const [engine, setEngine] = useState<UseNodeFalSettingsResult | null>(null);
  const [queue, setQueue] = useState<readonly StoredControlEdit[]>([]);
  const usedEngine = useRef<UseNodeFalSettingsResult | null>(null);

  const queueEdit = useCallback((edit: StoredControlEdit) => {
    if (edit.handler === ASPECT_RATIO_EDIT) {
      onAspectRatioChange(String(edit.args[0]));
      return;
    }
    onEditStart();
    setQueue(current => [...current, edit]);
  }, [onAspectRatioChange, onEditStart]);

  const storedInput = useMemo(() => buildStoredControlsInput(context, queueEdit), [context, queueEdit]);

  useEffect(() => {
    const [edit, ...rest] = queue;
    if (!edit || !engine || usedEngine.current === engine || (storedInput && !engine.isReady)) return;
    if (edit.handler === PICK_MODEL) engine.selectModel(String(edit.args[0]));
    else if (engine.controlsInput) applyStoredControlEdit(engine.controlsInput, edit);
    else return;
    usedEngine.current = engine;
    setQueue(rest);
  }, [engine, queue, storedInput]);

  const needsEngine = isEdited || queue.length > 0;
  const controlsInput = engine?.controlsInput ?? storedInput;
  const controls = useMemo(() => buildNodeModelControls(context, controlsInput, queueEdit), [context, controlsInput, queueEdit]);
  const pickModel = useCallback((pickerId: string) => {
    queueEdit({ handler: PICK_MODEL, args: [pickerId] });
  }, [queueEdit]);

  return { needsEngine, controls, controlsInput, pickModel, flush: useCallback(() => engine?.flush(), [engine]), onEngineUpdate: setEngine };
}
