import { useEffect, useRef, useState, type FC } from 'react';
import type { Translate } from '../../../../localization/index.mjs';
import { useLocale } from '../../localization/LocaleProvider';
import type { ChatTranscriptEntry } from '../../services/canvasAgent/transcriptTypes';
import { getApprovalTitle } from './agentToolLabels';

const MAX_ANNOUNCEMENTS = 5;

type Announcement = { id: string; text: string };

export const toSpokenText = (markdown: string) => markdown
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(?:#{1,6}|[-*+]|>)\s+/gm, '')
  .replace(/^\s*\|?(?:\s*:?-{2,}:?\s*\|?)+\s*$/gm, '')
  .replace(/\*\*|__|`+/g, '')
  .replace(/\s*\|\s*/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const describe = (entry: ChatTranscriptEntry, t: Translate): Announcement[] => {
  if (entry.kind === 'assistant') {
    const text = toSpokenText(entry.text);
    return text ? [{ id: entry.id, text: t('agent.announce.reply', { text }) }] : [];
  }
  if (entry.kind === 'notice') return [{ id: entry.id, text: entry.text }];
  if (entry.kind !== 'approval' || entry.status !== 'pending') return [];
  const title = getApprovalTitle(entry.summary.tool, t, entry.summary.outputCount);
  const named = entry.summary.modelLabel ? t('agent.approval.titleWithModel', { title, model: entry.summary.modelLabel }) : title;
  return [{ id: entry.id, text: t('agent.announce.approval', { title: named }) }];
};

export const ChatAnnouncer: FC<{ conversationId: string | null; entries: readonly ChatTranscriptEntry[]; isActiveRunning: boolean }> = ({ conversationId, entries, isActiveRunning }) => {
  const { t } = useLocale();
  const heard = useRef(new Set(entries.map(entry => entry.id)));
  const lastConversation = useRef(conversationId);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  useEffect(() => {
    const opened = lastConversation.current !== conversationId && !isActiveRunning;
    lastConversation.current = conversationId;
    const fresh = entries.filter(entry => !heard.current.has(entry.id));
    fresh.forEach(entry => heard.current.add(entry.id));
    if (opened) {
      setAnnouncements([]);
      return;
    }
    const added = fresh.flatMap(entry => describe(entry, t));
    if (added.length > 0) setAnnouncements(current => [...current, ...added].slice(-MAX_ANNOUNCEMENTS));
  }, [conversationId, entries, isActiveRunning, t]);

  return (
    <div role="log" aria-live="polite" aria-relevant="additions" aria-label={t('chat.heading')} className="sr-only">
      {announcements.map(({ id, text }) => <p key={id}>{text}</p>)}
    </div>
  );
};
