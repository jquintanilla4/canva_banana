import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { checkCanvasPromptDraft, createCanvasPromptSnapshot, type CanvasPromptAgent } from '../services/canvasPromptAgent';

type CanvasPromptAgentInput = Omit<Parameters<typeof createCanvasPromptSnapshot>[0], 'document'> & {
  getCanvasDocument: () => Parameters<typeof createCanvasPromptSnapshot>[0]['document'];
  setPrompt: (prompt: string) => void;
};

export const useCanvasPromptAgent = (input: CanvasPromptAgentInput): CanvasPromptAgent => {
  const current = useRef(input);
  useLayoutEffect(() => { current.current = input; });
  const capture = useCallback(() => createCanvasPromptSnapshot({ ...current.current, document: current.current.getCanvasDocument() }), []);
  const apply = useCallback<CanvasPromptAgent['apply']>((snapshot, draft) => {
    const check = checkCanvasPromptDraft(snapshot, capture(), draft);
    if (check !== 'ready') return check;
    current.current.setPrompt(draft.text);
    return 'applied';
  }, [capture]);
  return useMemo(() => ({ capture, apply }), [capture, apply]);
};
