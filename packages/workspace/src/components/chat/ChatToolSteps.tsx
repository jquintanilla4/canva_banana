import React, { useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { ChevronDownIcon } from '../Icons';
import type { ToolEntry } from '../../services/canvasAgent/transcriptTypes';
import { getToolLabel } from './agentToolLabels';

const STATUS_DOT: Record<ToolEntry['status'], string> = {
  running: 'bg-cyan-300 animate-pulse',
  done: 'bg-cyan-300/60',
  error: 'bg-red-300',
  denied: 'bg-amber-300',
  interrupted: 'bg-gray-500',
};

const formatDetail = (text: string | undefined): string => {
  if (!text) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

const ToolStep: React.FC<{ entry: ToolEntry }> = ({ entry }) => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const statusText = entry.status === 'error' ? t('agent.tool.failed')
    : entry.status === 'denied' ? t('agent.tool.denied')
      : entry.status === 'interrupted' ? t('agent.tool.interrupted')
        : null;
  return (
    <li className="relative pl-4">
      <span aria-hidden="true" className={`absolute left-[-3.5px] top-[0.55rem] h-1.5 w-1.5 rounded-full ${STATUS_DOT[entry.status]}`} />
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
        className="flex w-full min-w-0 items-center gap-1.5 py-0.5 text-left text-xs text-gray-400 transition-colors hover:text-gray-200"
      >
        <span className="truncate">{getToolLabel(entry.name, t, entry.status)}</span>
        {statusText && <span className={entry.status === 'error' ? 'text-red-200' : 'text-gray-500'}>{statusText}</span>}
        <ChevronDownIcon className={`ml-auto h-2.5 w-2.5 shrink-0 text-gray-600 transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && (
        <pre className="mb-1 mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-black/30 px-2 py-1.5 text-[11px] leading-4 text-gray-400">
          {[entry.args === '{}' ? '' : formatDetail(entry.args), formatDetail(entry.result)].filter(Boolean).join('\n\n')}
        </pre>
      )}
    </li>
  );
};

export const ChatToolSteps: React.FC<{ entries: ToolEntry[] }> = ({ entries }) => {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const collapsible = entries.length > 3 && entries.every(entry => entry.status !== 'running');
  const visible = collapsible && !expanded ? entries.slice(-2) : entries;
  return (
    <div className="ml-1 border-l border-white/10">
      {collapsible && !expanded && (
        <button type="button" onClick={() => setExpanded(true)} className="pl-4 text-xs text-gray-500 transition-colors hover:text-gray-300">
          {t('agent.moreSteps', { count: entries.length - visible.length })}
        </button>
      )}
      <ul>{visible.map(entry => <ToolStep key={entry.id} entry={entry} />)}</ul>
    </div>
  );
};
