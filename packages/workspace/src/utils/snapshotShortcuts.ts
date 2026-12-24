import { isApplePlatform } from './applePlatform';

export type SnapshotShortcut = 'import' | 'save' | 'export' | 'close';

const SHORTCUTS: Record<SnapshotShortcut, { key: string; shift: boolean }> = {
  import: { key: 'O', shift: false },
  save: { key: 'S', shift: false },
  export: { key: 'S', shift: true },
  close: { key: 'W', shift: false },
};

const SHORTCUT_NAMES = Object.keys(SHORTCUTS) as SnapshotShortcut[];

const formatShortcut = (shortcut: SnapshotShortcut, modifier: string): string => {
  const { key, shift } = SHORTCUTS[shortcut];
  return [modifier, ...(shift ? ['Shift'] : []), key].join('+');
};

export const getSnapshotShortcutLabel = (shortcut: SnapshotShortcut): string => formatShortcut(shortcut, isApplePlatform() ? 'Cmd' : 'Ctrl');

export const getSnapshotAriaShortcut = (shortcut: SnapshotShortcut): string => formatShortcut(shortcut, isApplePlatform() ? 'Meta' : 'Control');

export const findSnapshotShortcut = ({ key, code, metaKey, ctrlKey, altKey, shiftKey }: KeyboardEvent): SnapshotShortcut | undefined => {
  const hasModifier = isApplePlatform() ? metaKey && !ctrlKey : ctrlKey && !metaKey;
  if (!hasModifier || altKey) return undefined;
  const isLatinLetter = /^[a-z]$/i.test(key);
  return SHORTCUT_NAMES.find(name => {
    const shortcut = SHORTCUTS[name];
    const matchesKey = isLatinLetter ? key.toUpperCase() === shortcut.key : code === `Key${shortcut.key}`;
    return matchesKey && shiftKey === shortcut.shift;
  });
};
