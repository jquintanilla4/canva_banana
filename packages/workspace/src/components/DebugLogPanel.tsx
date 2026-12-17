import { useLocale } from '../localization/LocaleProvider';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DebugLogEntry } from '../services/debugLog';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';
import { filterDebugLogEntries, formatDebugLogTimestamp, presentDebugLogEntries } from '../utils/debugLogPresenter';
import { DebugLogMediaResult } from './DebugLogMediaResult';

interface DebugLogPanelProps {
  entries: DebugLogEntry[];
  onClose: () => void;
  onClear: () => void;
  onCopy: () => void;
  initialSearch?: string;
  initialMediaOnly?: boolean;
}

const directionColors: Record<DebugLogEntry['direction'], string> = {
  outbound: 'text-blue-400',
  inbound: 'text-green-400',
  info: 'text-gray-400',
  error: 'text-red-400',
};

const toolbarButtonClassName = 'px-3 py-1 text-xs font-mono rounded bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors border border-gray-600 focus-visible:outline-2 focus-visible:outline-blue-400';

export const DebugLogPanel: React.FC<DebugLogPanelProps> = ({
  entries,
  onClose,
  onClear,
  onCopy,
  initialSearch = '',
  initialMediaOnly = false,
}) => {
  const { t } = useLocale();
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [mediaOnly, setMediaOnly] = useState(initialMediaOnly);
  const contentRef = useRef<HTMLDivElement>(null);
  const presentedEntries = useMemo(() => presentDebugLogEntries(entries), [entries]);
  const visibleEntries = useMemo(() => filterDebugLogEntries({ entries: presentedEntries, search, mediaOnly }), [presentedEntries, search, mediaOnly]);

  useEffect(() => {
    if (contentRef.current && !search.trim() && !mediaOnly) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [entries, search, mediaOnly]);

  useEffect(() => {
    if (contentRef.current && (search.trim() || mediaOnly)) {
      contentRef.current.scrollTop = 0;
    }
  }, [search, mediaOnly]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleCopy = () => {
    onCopy();
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 1500);
  };

  const emptyMessage = search.trim()
    ? 'debug.noMatches'
    : mediaOnly ? 'debug.noMedia' : 'debug.empty';

  return (
    <div className={`fixed inset-0 ${OVERLAY_LAYER_CLASS_NAMES.blockingModal} flex items-center justify-center bg-black/70 px-4`}>
      <button type="button" aria-label={t('debug.close')} onClick={onClose} className="absolute inset-0 cursor-default" />
      <div role="dialog" aria-modal="true" aria-labelledby="debug-log-title" className="relative z-10 w-full max-w-3xl max-h-[70vh] rounded-lg border border-gray-700 bg-gray-950 shadow-2xl flex flex-col">
        <header className="px-4 py-3 border-b border-gray-700 flex flex-wrap items-center gap-2 flex-shrink-0">
          <h2 id="debug-log-title" className="mr-1 text-sm font-mono font-semibold text-green-400">{t('debug.title')}</h2>
          <label className="min-w-32 flex-1">
            <span className="sr-only">{t('debug.searchLogs')}</span>
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t('debug.searchLogs')} className="w-full rounded border border-gray-600 bg-black px-2 py-1 text-xs font-mono text-gray-200 placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-blue-400" />
          </label>
          <button type="button" aria-pressed={mediaOnly} onClick={() => setMediaOnly(value => !value)} className={`${toolbarButtonClassName} ${mediaOnly ? 'border-green-500 text-green-400' : ''}`}>{t('debug.mediaResults')}</button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClear} className={toolbarButtonClassName}>{t('common.clear')}</button>
            <button type="button" onClick={handleCopy} className={toolbarButtonClassName}>{t(copyFeedback ? 'debug.copied' : 'debug.copyLatestGeneration')}</button>
            <button type="button" onClick={onClose} className={toolbarButtonClassName}>{t('menu.close')}</button>
          </div>
        </header>
        <div ref={contentRef} className="flex-1 overflow-y-auto p-4 font-mono text-xs bg-black">
          {visibleEntries.length === 0 ? (
            <p role="status" className="text-gray-500">{t(emptyMessage)}</p>
          ) : visibleEntries.map(result => mediaOnly ? (
            <DebugLogMediaResult key={result.entry.id} result={result} />
          ) : (
            <div key={result.entry.id} className="mb-4">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-gray-500">[{formatDebugLogTimestamp(result.entry.timestamp)}]</span>
                <span className={directionColors[result.entry.direction]}>[{result.entry.direction.toUpperCase()}]</span>
                <span className="break-all text-white">{result.entry.title}</span>
              </div>
              <pre className="text-gray-300 whitespace-pre-wrap break-all pl-2 border-l-2 border-gray-700">{result.json}</pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
