import { useLocale } from '../../localization/LocaleProvider';
import type { CanvasMediaDownloadProgress } from '../../services/canvasMediaDownloadService';
import { KEYBOARD_SHORTCUT_LABELS } from '../../utils/keyboardShortcutLabels';
import { BypassIcon, DeleteIcon, GroupIcon, MicrophoneIcon, RedoIcon, StarIcon, StopIcon, UndoIcon, UploadIcon } from '../Icons';
import { DownloadButton, ToolButton } from '../Toolbar';

export type NodeSelectionActions = {
  itemCount: number;
  canGroup: boolean;
  canBypass: boolean;
  isBypassed: boolean;
  isFavorite: boolean;
  deletes: 'nodes' | 'items' | null;
  toggleFavorite: () => void;
  download: () => void;
  group: () => void;
  toggleBypass: () => void;
  remove: () => void;
};

type NodeToolbarProps = {
  selection: NodeSelectionActions;
  isRecording: boolean;
  downloadProgress: CanvasMediaDownloadProgress | null;
  canUndo: boolean;
  canRedo: boolean;
  onRecordToggle: () => void;
  onUpload: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

const GROUP_CLASS_NAME = 'flex h-full items-center space-x-2 border-r border-gray-600 pr-4';
const ICON_CLASS_NAME = 'h-4 w-4';

export const NodeToolbar = ({ selection, isRecording, downloadProgress, canUndo, canRedo, onRecordToggle, onUpload, onUndo, onRedo }: NodeToolbarProps) => {
  const { t } = useLocale();
  const { itemCount, canGroup, canBypass, isBypassed, isFavorite, deletes, toggleFavorite, download, group, toggleBypass, remove } = selection;
  const RecordIcon = isRecording ? StopIcon : MicrophoneIcon;
  return (
    <header className="pointer-events-auto flex h-12 items-center space-x-4 rounded-lg bg-gray-900/70 px-3 py-2 shadow-xl backdrop-blur-sm" data-testid="node-toolbar">
      <div className={GROUP_CLASS_NAME}>
        <ToolButton
          label={t(isRecording ? 'canvas.stopRecording' : 'canvas.recordAudio')}
          shortcut={KEYBOARD_SHORTCUT_LABELS.recordAudio}
          isActive={isRecording}
          activeClassName="bg-red-600 text-white"
          onClick={onRecordToggle}
        >
          <RecordIcon className={ICON_CLASS_NAME} />
        </ToolButton>
        <ToolButton label={t('canvas.upload')} isActive={false} onClick={onUpload}><UploadIcon className={ICON_CLASS_NAME} /></ToolButton>
      </div>
      <div className={GROUP_CLASS_NAME}>
        <ToolButton label={t('menu.undo')} shortcut={KEYBOARD_SHORTCUT_LABELS.undo} isActive={false} disabled={!canUndo} onClick={onUndo}>
          <UndoIcon className={ICON_CLASS_NAME} />
        </ToolButton>
        <ToolButton label={t('menu.redo')} shortcut={KEYBOARD_SHORTCUT_LABELS.redo} isActive={false} disabled={!canRedo} onClick={onRedo}>
          <RedoIcon className={ICON_CLASS_NAME} />
        </ToolButton>
      </div>
      <div className="flex h-full items-center space-x-2">
        <ToolButton label={t(isFavorite ? 'canvas.removeFavorite' : 'canvas.addFavorite')} isActive={false} disabled={itemCount === 0} onClick={toggleFavorite}>
          <StarIcon className={`${ICON_CLASS_NAME} ${isFavorite ? 'text-amber-300' : ''}`} />
        </ToolButton>
        <DownloadButton itemCount={itemCount} progress={downloadProgress} onDownload={download} />
        <ToolButton label={t('nodes.group.create')} shortcut={KEYBOARD_SHORTCUT_LABELS.groupNodes} isActive={false} disabled={!canGroup} onClick={group}>
          <GroupIcon className={ICON_CLASS_NAME} />
        </ToolButton>
        <ToolButton
          label={t(isBypassed ? 'nodes.bypass.turnOff' : 'nodes.bypass.turnOn')}
          shortcut={KEYBOARD_SHORTCUT_LABELS.bypassNodes}
          isActive={isBypassed}
          disabled={!canBypass}
          onClick={toggleBypass}
        >
          <BypassIcon className={ICON_CLASS_NAME} />
        </ToolButton>
        <ToolButton
          label={t(deletes === 'nodes' ? 'nodes.selection.deleteNodes' : 'nodes.selection.deleteItems')}
          isActive={deletes !== null}
          activeClassName="bg-red-600 hover:bg-red-500"
          disabled={deletes === null}
          onClick={remove}
        >
          <DeleteIcon className={ICON_CLASS_NAME} />
        </ToolButton>
      </div>
    </header>
  );
};
