import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';

export type ToolDraft<Value> = { shown: Value; isDrafting: boolean; set: (value: Value) => void; commit: () => void; cancel: () => void };

type ToolDraftArgs<Value> = { nodeId: string; editors: NodeEditors; value: Value; onCommit: (value: Value) => void };

export function useToolDraft<Value>({ nodeId, editors, value, onCommit }: ToolDraftArgs<Value>): ToolDraft<Value> {
  const [draft, setDraft] = useState<{ value: Value } | null>(null);
  const held = useRef<{ value: Value } | null>(null);
  const latestCommit = useRef(onCommit);
  useLayoutEffect(() => { latestCommit.current = onCommit; });

  const hold = useCallback((next: { value: Value } | null) => {
    held.current = next;
    setDraft(next);
  }, []);
  const commit = useCallback(() => {
    const { current } = held;
    if (!current) return;
    hold(null);
    latestCommit.current(current.value);
  }, [hold]);
  const set = useCallback((next: Value) => hold({ value: next }), [hold]);
  const cancel = useCallback(() => hold(null), [hold]);

  useEffect(() => editors.register(nodeId, { flush: commit }), [commit, editors, nodeId]);
  useEffect(() => commit, [commit]);

  return { shown: draft ? draft.value : value, isDrafting: draft !== null, set, commit, cancel };
}
