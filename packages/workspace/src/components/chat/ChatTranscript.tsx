import React, { useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { CopyIcon } from '../Icons';
import { writeClipboardText } from '../../services/clipboardService';
import type { ApprovalEntry, ChatTranscriptEntry, ToolEntry } from '../../services/canvasAgent/transcriptTypes';
import { AssistantMarkdown } from './AssistantMarkdown';
import { ChatToolSteps } from './ChatToolSteps';
import { ChatResultCard, type ResultCardActions } from './ChatResultCard';
import { ChatApprovalCard, type ApprovalCardActions } from './ChatApprovalCard';

export type TranscriptActions = ResultCardActions & ApprovalCardActions;

type TranscriptBlock =
  | { kind: 'entry'; entry: Exclude<ChatTranscriptEntry, ToolEntry> }
  | { kind: 'tools'; id: string; entries: ToolEntry[]; approvals: ApprovalEntry[]; sealed: boolean };

export const groupTranscript = (entries: readonly ChatTranscriptEntry[]): TranscriptBlock[] => {
  const blocks: TranscriptBlock[] = [];
  for (const entry of entries) {
    const last = blocks.at(-1);
    if (entry.kind === 'tool' && entry.retrying) continue;
    if (entry.kind === 'tool') {
      if (last?.kind === 'tools' && !last.sealed) last.entries.push(entry);
      else blocks.push({ kind: 'tools', id: entry.id, entries: [entry], approvals: [], sealed: false });
    } else if (entry.kind === 'approval' && entry.status !== 'pending' && last?.kind === 'tools'
      && last.entries.some(tool => tool.id === entry.toolCallId)) {
      last.approvals.push(entry);
      last.sealed = true;
    } else {
      blocks.push({ kind: 'entry', entry });
    }
  }
  return blocks;
};

const CopyReplyButton: React.FC<{ text: string }> = ({ text }) => {
  const { t } = useLocale();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await writeClipboardText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
    window.setTimeout(() => setStatus('idle'), 1600);
  };
  const label = status === 'copied' ? t('chat.replyCopied') : status === 'failed' ? t('chat.copyFailed') : t('chat.copyReply');
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      title={label}
      className="flex h-6 items-center gap-1 rounded px-1 text-[11px] text-gray-500 opacity-0 transition-opacity hover:text-gray-200 focus-visible:opacity-100 group-hover:opacity-100"
    >
      <CopyIcon className="h-3 w-3" />
      {status !== 'idle' && <span>{label}</span>}
    </button>
  );
};

const EntryView: React.FC<{ entry: Exclude<ChatTranscriptEntry, ToolEntry>; actions: TranscriptActions }> = ({ entry, actions }) => {
  switch (entry.kind) {
    case 'user':
      return (
        <div className="flex justify-end">
          <div className="max-w-[86%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-cyan-500/18 px-3 py-2 text-sm leading-6 text-cyan-50">{entry.text}</div>
        </div>
      );
    case 'assistant':
      return (
        <div className="group">
          <AssistantMarkdown text={entry.text} />
          <CopyReplyButton text={entry.text} />
        </div>
      );
    case 'notice':
      return (
        <p className={`rounded-md px-3 py-2 text-xs ${entry.tone === 'error' ? 'border border-red-300/25 bg-red-400/10 text-red-100' : 'text-gray-500'}`}>
          {entry.text}
        </p>
      );
    case 'approval':
      return <ChatApprovalCard entry={entry} actions={actions} />;
    default:
      return null;
  }
};

const ToolBlock: React.FC<{ entries: ToolEntry[]; approvals: ApprovalEntry[]; actions: TranscriptActions }> = ({ entries, approvals, actions }) => (
  <div className="space-y-2">
    <ChatToolSteps entries={entries} />
    {approvals.map(approval => <ChatApprovalCard key={approval.id} entry={approval} actions={actions} />)}
    {entries.flatMap(entry => entry.card ? [<ChatResultCard key={`${entry.id}-card`} card={entry.card} actions={actions} />] : [])}
  </div>
);

export const ChatTranscript: React.FC<{
  entries: readonly ChatTranscriptEntry[];
  streamingText: string;
  isRunning: boolean;
  actions: TranscriptActions;
}> = ({ entries, streamingText, isRunning, actions }) => {
  const { t } = useLocale();
  const blocks = groupTranscript(entries);
  const lastBlock = blocks.at(-1);
  const awaitingApproval = lastBlock?.kind === 'entry' && lastBlock.entry.kind === 'approval' && lastBlock.entry.status === 'pending';
  const toolRunning = lastBlock?.kind === 'tools' && lastBlock.entries.some(entry => entry.status === 'running');
  const showWorking = isRunning && !streamingText && !toolRunning && !awaitingApproval;
  return (
    <div className="space-y-3">
      {blocks.map(block => block.kind === 'tools'
        ? <ToolBlock key={block.id} entries={block.entries} approvals={block.approvals} actions={actions} />
        : <EntryView key={block.entry.id} entry={block.entry} actions={actions} />)}
      {streamingText && <AssistantMarkdown text={streamingText} />}
      {showWorking && <p role="status" className="text-xs text-gray-500">{t('agent.status.working')}</p>}
    </div>
  );
};
