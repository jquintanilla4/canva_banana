import React, { useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { writeClipboardText } from '../../services/clipboardService';
import type { ResultCard } from '../../services/canvasAgent/transcriptTypes';

export type ResultCardActions = {
  usePrompt: (text: string) => void;
};

type PromptDraftCard = Extract<ResultCard, { kind: 'promptDraft' }>;

const CARD_BUTTON_CLASS = 'rounded-md px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-default';
const LONG_PROMPT_CHARS = 280;

const PromptDraftView: React.FC<{ card: PromptDraftCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const [status, setStatus] = useState<'idle' | 'used' | 'restored' | 'copied'>('idle');
  const [expanded, setExpanded] = useState(false);
  const isLong = card.text.length > LONG_PROMPT_CHARS;
  const statusText = status === 'used' ? t('agent.result.prompt.used')
    : status === 'restored' ? t('agent.result.prompt.restored')
      : status === 'copied' ? t('agent.result.copied')
        : null;
  const copy = async () => {
    try {
      await writeClipboardText(card.text);
      setStatus('copied');
    } catch {
      setStatus('idle');
    }
  };
  return (
    <div className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.04] px-3 py-2.5">
      <p className="mb-1 text-[11px] font-semibold text-cyan-200/80">
        {card.mode === 'video' ? t('agent.result.prompt.video') : t('agent.result.prompt.image')}
      </p>
      <p className={`whitespace-pre-wrap break-words text-sm leading-6 text-gray-100 ${isLong && !expanded ? 'line-clamp-5' : ''}`}>{card.text}</p>
      {isLong && (
        <button type="button" onClick={() => setExpanded(prev => !prev)} className="mt-1 text-xs text-gray-400 hover:text-gray-200">
          {expanded ? t('agent.result.showLess') : t('agent.result.showMore')}
        </button>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => { actions.usePrompt(card.text); setStatus('used'); }}
          className={`${CARD_BUTTON_CLASS} bg-cyan-300/15 text-cyan-50 hover:bg-cyan-300/25`}
        >
          {t('agent.result.prompt.use')}
        </button>
        {card.previous && (
          <button
            type="button"
            onClick={() => { actions.usePrompt(card.previous ?? ''); setStatus('restored'); }}
            className={`${CARD_BUTTON_CLASS} text-gray-300 hover:bg-white/5`}
          >
            {t('agent.result.prompt.restore')}
          </button>
        )}
        <button type="button" onClick={copy} className={`${CARD_BUTTON_CLASS} text-gray-300 hover:bg-white/5`}>
          {t('agent.result.copy')}
        </button>
        {statusText && <span role="status" className="text-xs text-gray-500">{statusText}</span>}
      </div>
    </div>
  );
};

export const ChatResultCard: React.FC<{ card: ResultCard; actions: ResultCardActions }> = ({ card, actions }) => {
  switch (card.kind) {
    case 'promptDraft':
      return <PromptDraftView card={card} actions={actions} />;
    default:
      return null;
  }
};
