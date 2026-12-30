import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const TEXT_COMMIT_DELAY_MS = 600;

export type CommittedText = { text: string; setText: (text: string) => void; flush: () => void };

export function useCommittedText(value: string, commit: (text: string) => void): CommittedText {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestCommit = useRef(commit);
  useLayoutEffect(() => { latestCommit.current = commit; });
  const committed = useRef(value);
  const ownChange = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (value === committed.current) return;
    committed.current = value;
    const isOwnChange = value === ownChange.current;
    ownChange.current = null;
    if (isOwnChange || pending.current === null) return;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    setDraft(null);
  }, [value]);

  const flush = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    ownChange.current = text;
    latestCommit.current(text);
    setDraft(null);
  }, []);

  const setText = useCallback((text: string) => {
    pending.current = text;
    setDraft(text);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(flush, TEXT_COMMIT_DELAY_MS);
  }, [flush]);

  useEffect(() => flush, [flush]);

  return { text: draft ?? value, setText, flush };
}
