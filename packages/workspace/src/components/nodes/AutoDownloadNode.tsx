import { memo, useCallback, useSyncExternalStore } from 'react';
import type { NodeProps } from '@xyflow/react';
import type { MessageKey } from '../../../../localization/index.mjs';
import { IDLE_AUTO_DOWNLOAD, type AutoDownloadState } from '../../hooks/useAutoDownloads';
import { useLocale } from '../../localization/LocaleProvider';
import { isBypassed } from '../../services/nodeGraph/bypass';
import type { AutoDownloadNodeView } from '../../services/nodeGraph/deriveGraph';
import type { FlowNode, FlowNodeData } from '../../services/nodeGraph/flowElements';
import { FolderIcon } from '../Icons';
import { FieldLabel, PlainField } from './NodeField';
import { NODE_BUTTON_CLASS_NAME, NodeFooter } from './NodeFooter';
import { MENU_FIELD_CLASS_NAME } from './NodeSettings';
import { NodeShell } from './NodeShell';
import { useNodeActions } from './NodeViewContext';
import { useNodeMenuItems } from './useNodeMenuItems';

const PROBLEM_NOTES: Record<NonNullable<AutoDownloadState['problem']>, MessageKey> = {
  missing: 'nodes.autoDownload.missing',
  unknown: 'nodes.autoDownload.unknown',
  needs_permission: 'nodes.autoDownload.needsPermission',
  failed: 'nodes.autoDownload.failed',
};

const ACTION_CLASS_NAME = `${NODE_BUTTON_CLASS_NAME} whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#252a33]`;
const PRIMARY_CLASS_NAME = `${NODE_BUTTON_CLASS_NAME} whitespace-nowrap bg-blue-600! font-semibold text-white! hover:bg-blue-500!`;

const useAutoDownloadState = (nodeId: string): AutoDownloadState => {
  const { autoDownloads: { store } } = useNodeActions();
  return useSyncExternalStore(store.subscribe, useCallback(() => store.get().get(nodeId) ?? IDLE_AUTO_DOWNLOAD, [nodeId, store]));
};

const SaveNote = ({ state, hasFolder }: { state: AutoDownloadState; hasFolder: boolean }) => {
  const { t } = useLocale();
  const { isSaving, waiting, lastFile, problem } = state;
  if (isSaving) return <>{t('nodes.autoDownload.saving')}</>;
  if (problem) {
    const note = t(PROBLEM_NOTES[problem]);
    return <span className="text-amber-200" title={note}>{note}</span>;
  }
  if (!hasFolder) return <>{waiting > 0 ? t('nodes.autoDownload.waiting', { count: waiting }) : t('nodes.autoDownload.needsFolder')}</>;
  if (!lastFile) return <>{t('nodes.autoDownload.ready')}</>;
  const note = t('nodes.autoDownload.saved', { name: lastFile });
  return <span className="break-all" title={note}>{note}</span>;
};

const AutoDownloadBody = ({ id, data, view }: { id: string; data: FlowNodeData; view: AutoDownloadNodeView }) => {
  const { t } = useLocale();
  const { autoDownloads } = useNodeActions();
  const state = useAutoDownloadState(view.id);
  const { choosesFolder } = autoDownloads;
  const { folder } = view.node;
  const hasFolder = folder !== undefined || !choosesFolder;
  const hasFiles = data.inputs.some(({ wires }) => wires.some(({ item, isUnused }) => item && !isUnused));
  const chooseFolder = () => { void autoDownloads.chooseFolder(id); };
  const isOff = isBypassed(view);
  const needsNewFolder = !hasFolder || state.problem === 'unknown';
  return (
    <>
      <div className="shrink-0 px-[10px] pb-[12px] pt-[2px]">
        {choosesFolder ? (
          <button
            type="button"
            data-autofocus="true"
            onClick={chooseFolder}
            title={folder?.name}
            aria-label={folder ? t('nodes.autoDownload.changeFolder', { name: folder.name }) : t('nodes.autoDownload.chooseFolder')}
            className={MENU_FIELD_CLASS_NAME}
          >
            <FieldLabel>{t('nodes.autoDownload.folder')}</FieldLabel>
            <span className="min-w-0 truncate">{folder?.name ?? t('nodes.autoDownload.noFolder')}</span>
            <FolderIcon className="shrink-0" aria-hidden="true" />
          </button>
        ) : (
          <PlainField label={t('nodes.autoDownload.folder')}>
            <span className="min-w-0 truncate font-medium text-gray-100">{t('nodes.autoDownload.browserDownloads')}</span>
          </PlainField>
        )}
      </div>
      <NodeFooter note={<span role="status">{isOff && !state.isSaving ? t('nodes.blocked.bypassed') : <SaveNote state={state} hasFolder={hasFolder} />}</span>}>
        {needsNewFolder && <button type="button" onClick={chooseFolder} className={PRIMARY_CLASS_NAME}>{t('nodes.autoDownload.chooseFolder')}</button>}
        {!needsNewFolder && state.problem === 'needs_permission' && (
          <button type="button" onClick={() => { void autoDownloads.allow(id); }} className={PRIMARY_CLASS_NAME}>{t('nodes.autoDownload.allow')}</button>
        )}
        {!needsNewFolder && state.problem !== 'needs_permission' && (
          <button type="button" disabled={isOff || state.isSaving || !hasFiles} onClick={() => autoDownloads.saveNow(id)} title={t('nodes.autoDownload.saveNowHint')} className={ACTION_CLASS_NAME}>
            {t(state.problem ? 'nodes.autoDownload.tryAgain' : 'nodes.autoDownload.saveNow')}
          </button>
        )}
      </NodeFooter>
    </>
  );
};

export const AutoDownloadNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const { autoDownloads: { choosesFolder } } = useNodeActions();
  const menuItems = useNodeMenuItems(id, data);
  const { view } = data;
  if (view.kind !== 'autoDownload') return null;
  const summary = choosesFolder ? view.node.folder?.name ?? t('nodes.autoDownload.needsFolder') : t('nodes.autoDownload.browserDownloads');
  return (
    <NodeShell id={id} data={data} selected={selected} menuItems={menuItems} summary={summary}>
      <AutoDownloadBody id={id} data={data} view={view} />
    </NodeShell>
  );
});
AutoDownloadNode.displayName = 'AutoDownloadNode';
