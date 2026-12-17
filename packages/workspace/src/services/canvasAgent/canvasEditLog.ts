import { createConversationId } from '../chatHistoryService';

const MAX_EDITS = 50;

export const createCanvasEditLog = <State extends object>() => {
  const edits = new Map<string, State>();
  const listeners = new Set<() => void>();
  let last: string | null = null;

  const record = (state: State) => {
    const editId = createConversationId();
    edits.set(editId, state);
    last = editId;
    while (edits.size > MAX_EDITS) {
      const oldest = edits.keys().next().value;
      if (oldest === undefined) break;
      edits.delete(oldest);
    }
    listeners.forEach(listener => listener());
    return editId;
  };

  return {
    record,
    stateOf: (editId: string) => edits.get(editId),
    lastId: () => last,
    notify: () => listeners.forEach(listener => listener()),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
};
