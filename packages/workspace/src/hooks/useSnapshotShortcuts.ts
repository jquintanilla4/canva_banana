import { useEffect, useLayoutEffect, useRef } from 'react';
import { findSnapshotShortcut, type SnapshotShortcut } from '../utils/snapshotShortcuts';

type SnapshotShortcutArgs = {
  isBlocked: boolean;
  actions: Partial<Record<SnapshotShortcut, () => void>>;
};

export function useSnapshotShortcuts(args: SnapshotShortcutArgs): void {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const shortcut = findSnapshotShortcut(event);
      const action = shortcut && latest.current.actions[shortcut];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat && !latest.current.isBlocked) action();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
