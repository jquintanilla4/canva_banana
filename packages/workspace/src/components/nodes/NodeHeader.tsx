import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { formatDuration } from '../../services/audioService';
import { isBypassed } from '../../services/nodeGraph/bypass';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { MAX_NODE_NAME_CHARS } from '../../services/nodeGraph/nodeNames';
import { getHeaderColor, getNodeTitle, getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodeRunState } from '../../services/nodeGraph/runStore';
import { KebabIcon } from '../Icons';
import { NodeMenu, type NodeMenuItem } from './NodeMenu';
import { NodeNameField } from './NodeNameField';
import { useIsStored, useNodeActions, useNodeLod, useNodeNotes } from './NodeViewContext';
import { NotePinBadges } from './NotePinBadges';

const BODY_KEYS: ReadonlySet<string> = new Set(['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Delete', 'Backspace']);
const SHOWN_NOTES = 2;
const HIDDEN_WHEN_SMALL = 'group-data-[lod=compact]/nodes:hidden group-data-[lod=far]/nodes:hidden';

export const keepKeysInBody = (event: KeyboardEvent<HTMLElement>): void => {
  if (BODY_KEYS.has(event.key) && !event.metaKey && !event.ctrlKey) event.stopPropagation();
};

const RunTime = ({ startedAt }: { startedAt: number }) => {
  const { t } = useLocale();
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  return <>{t('nodes.meta.running', { time: formatDuration(Math.max(0, (now - startedAt) / 1000)) })}</>;
};

const RunMeta = ({ run }: { run: NodeRunState }) => {
  const { t } = useLocale();
  if (run.status === 'running') return <RunTime startedAt={run.startedAt} />;
  if (run.status === 'failed') return <span className="text-red-300">{t('nodes.meta.failed')}</span>;
  if (run.status === 'interrupted') return <span className="text-amber-200">{t('nodes.meta.interrupted')}</span>;
  return <>{run.status === 'done' ? t('nodes.meta.done', { seconds: run.seconds }) : t(`nodes.meta.${run.status}`)}</>;
};

const NodeTitle = ({ id, data: { view, kindLabel } }: { id: string; data: FlowNodeData }) => {
  const { t } = useLocale();
  const { nameNode, renamingNode, startRenaming } = useNodeActions();
  const lod = useNodeLod();
  const isRenaming = useIsStored(renamingNode, id);
  const kind = t(kindLabel);
  const name = getNodeTitle(view);
  if (isRenaming) {
    return (
      <span className="min-w-0 flex-1">
        <NodeNameField
          id={id}
          name={name ?? ''}
          label={t('nodes.name.label')}
          placeholder={kind}
          maxLength={MAX_NODE_NAME_CHARS}
          className="block h-[24px] w-full rounded-[5px] px-[6px] text-[12px] text-gray-100 group-data-[lod=compact]/nodes:h-[40px] group-data-[lod=compact]/nodes:text-[24px]"
          onDone={next => nameNode(id, next)}
        />
      </span>
    );
  }
  return (
    <span
      title={name ? t('nodes.name.full', { name, kind }) : t('nodes.name.hint')}
      onDoubleClick={event => {
        if (lod !== 'full') return;
        event.stopPropagation();
        startRenaming(id);
      }}
      className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-[16px] text-gray-100 group-data-[lod=compact]/nodes:text-[24px] group-data-[lod=compact]/nodes:leading-[30px]"
    >
      {name ?? kind}
    </span>
  );
};

type NodeHeaderProps = { id: string; data: FlowNodeData; meta?: ReactNode; menuItems: readonly NodeMenuItem[] };

export const NodeHeader = ({ id, data, meta, menuItems }: NodeHeaderProps) => {
  const { t } = useLocale();
  const { toggleFold } = useNodeActions();
  const notes = useNodeNotes(id);
  const { isOpen, outputType, run } = data;
  const color = getPortColor(outputType ?? 'text');
  const isOff = isBypassed(data.view) && run?.status !== 'running' && run?.status !== 'waiting';
  const shownMeta = isOff ? t('nodes.meta.bypassed') : run ? <RunMeta run={run} /> : meta;
  const foldLabel = t(isOpen ? 'nodes.menu.fold' : 'nodes.menu.unfold');
  return (
    <header
      className="group/header group-data-[node-bypassed]/node:relative group-data-[node-bypassed]/node:z-20 group-data-[node-bypassed]/node:saturate-50 flex h-[32px] shrink-0 items-center gap-[7px] border-b border-black/40 pl-[6px] pr-[10px] group-data-[lod=compact]/nodes:h-[52px] group-data-[lod=compact]/nodes:pl-[14px] group-data-[lod=far]/nodes:hidden"
      style={{ backgroundColor: getHeaderColor(outputType) }}
    >
      <button
        type="button"
        aria-label={foldLabel}
        aria-expanded={isOpen}
        title={foldLabel}
        onKeyDown={keepKeysInBody}
        onClick={event => {
          event.stopPropagation();
          toggleFold(id);
        }}
        className={`nodrag flex size-[18px] shrink-0 items-center justify-center rounded-[4px] hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300/70 ${HIDDEN_WHEN_SMALL}`}
      >
        <span className={`size-[9px] ${isOpen ? 'rounded-[3px]' : 'rounded-[3px] border-2 bg-transparent!'}`} style={{ backgroundColor: color, borderColor: color }} aria-hidden="true" />
      </button>
      <span className="hidden size-[16px] shrink-0 rounded-[5px] group-data-[lod=compact]/nodes:block" style={{ backgroundColor: run?.status === 'failed' ? '#f87171' : color }} aria-hidden="true" />
      <NodeTitle id={id} data={data} />
      {notes && <span className="flex shrink-0 items-center gap-[4px]" data-testid="node-notes"><NotePinBadges pins={notes} max={SHOWN_NOTES} onKeyDown={keepKeysInBody} /></span>}
      {shownMeta !== undefined && (
        <span className="shrink-0 text-[11px] leading-[16px] tabular-nums text-slate-300 group-data-[lod=compact]/nodes:hidden">{shownMeta}</span>
      )}
      <span className={`nodrag -mr-[5px] w-0 shrink-0 overflow-hidden opacity-0 focus-within:w-[22px] focus-within:opacity-100 group-hover/node:w-[22px] group-hover/node:opacity-100 group-data-[selected]/node:w-[22px] group-data-[selected]/node:opacity-100 has-[[aria-expanded=true]]:w-[22px] has-[[aria-expanded=true]]:opacity-100 ${HIDDEN_WHEN_SMALL}`} onKeyDown={keepKeysInBody}>
        <NodeMenu
          label={t('nodes.menu.open')}
          items={menuItems}
          className="flex size-[22px] items-center justify-center rounded-[5px] text-gray-300 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70 aria-expanded:bg-white/15"
        >
          <KebabIcon className="size-[11px]" aria-hidden="true" />
        </NodeMenu>
      </span>
    </header>
  );
};
