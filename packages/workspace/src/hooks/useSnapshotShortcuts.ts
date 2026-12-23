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
    const handleKeyDown = (capture: boolean) => (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const shortcut = findSnapshotShortcut(event);
      if (!shortcut || (shortcut === 'save') !== capture) return;
      const action = latest.current.actions[shortcut];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat && !latest.current.isBlocked) action();
    };
    const captureSave = handleKeyDown(true);
    const handleOtherShortcuts = handleKeyDown(false);
    window.addEventListener('keydown', captureSave, true);
    window.addEventListener('keydown', handleOtherShortcuts);
    return () => {
      window.removeEventListener('keydown', captureSave, true);
      window.removeEventListener('keydown', handleOtherShortcuts);
    };
  }, []);
}
