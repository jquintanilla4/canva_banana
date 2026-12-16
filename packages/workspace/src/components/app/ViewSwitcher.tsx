import { useState } from 'react';
import { useSplitAvailable } from '../../hooks/useWorkspaceView';
import { useLocale } from '../../localization/LocaleProvider';
import { getViewModeShortcut } from '../../utils/viewModeShortcuts';
import type { WorkspaceMode } from '../../utils/workspaceLayout';
import { CanvasViewIcon, NodeViewIcon, SplitViewIcon } from '../Icons';
import { Tooltip } from '../Tooltip';

const VIEW_MODES = [
  { mode: 'canvas', labelKey: 'view.modeCanvas', Icon: CanvasViewIcon },
  { mode: 'split', labelKey: 'view.modeSplit', Icon: SplitViewIcon },
  { mode: 'nodes', labelKey: 'view.modeNodes', Icon: NodeViewIcon },
] as const;

type ViewSwitcherProps = {
  mode: WorkspaceMode;
  chatOpen: boolean;
  notesOpen: boolean;
  onModeChange: (mode: WorkspaceMode) => void;
};

export const ViewSwitcher = ({ mode, chatOpen, notesOpen, onModeChange }: ViewSwitcherProps) => {
  const { t } = useLocale();
  const [isInUse, setIsInUse] = useState(false);
  const splitAvailable = useSplitAvailable({ chatOpen, notesOpen, watching: isInUse || mode !== 'canvas' });
  return (
    <div
      role="group"
      aria-label={t('view.switcher')}
      onPointerEnter={() => setIsInUse(true)}
      onPointerLeave={() => setIsInUse(false)}
      onFocus={() => setIsInUse(true)}
      onBlur={() => setIsInUse(false)}
      className="pointer-events-auto flex shrink-0 items-center gap-[2px] rounded-md bg-gray-900/70 p-[3px] shadow-xl backdrop-blur-sm"
    >
      {VIEW_MODES.map(({ mode: option, labelKey, Icon }) => {
        const isBlocked = option === 'split' && !splitAvailable;
        const isActive = mode === option;
        return (
          <Tooltip key={option} label={t(labelKey)} shortcut={getViewModeShortcut(option)} detail={isBlocked ? t('view.splitNoRoom') : undefined} placement="bottom">
            <button
              type="button"
              aria-label={t(labelKey)}
              aria-pressed={isActive}
              disabled={isBlocked}
              onClick={() => onModeChange(option)}
              className={`flex size-[26px] items-center justify-center rounded-[5px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-40 ${isActive ? 'bg-white/15 text-white' : 'text-gray-400 enabled:hover:bg-white/10 enabled:hover:text-white'}`}
            >
              <Icon className="size-[15px]" aria-hidden="true" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
};
