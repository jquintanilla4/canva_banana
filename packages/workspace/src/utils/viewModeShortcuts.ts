import { isApplePlatform } from './applePlatform';
import type { WorkspaceMode } from './workspaceLayout';

const VIEW_MODES: readonly WorkspaceMode[] = ['canvas', 'split', 'nodes'];

export const getViewModeShortcut = (mode: WorkspaceMode): string => (
  `${isApplePlatform() ? 'Cmd+Option' : 'Ctrl+Shift'}+${VIEW_MODES.indexOf(mode) + 1}`
);

export const findViewMode = ({ code, metaKey, ctrlKey, altKey, shiftKey }: KeyboardEvent): WorkspaceMode | undefined => {
  const hasModifiers = isApplePlatform() ? metaKey && altKey && !ctrlKey && !shiftKey : ctrlKey && shiftKey && !metaKey && !altKey;
  return hasModifiers ? VIEW_MODES.find((_mode, index) => code === `Digit${index + 1}`) : undefined;
};
