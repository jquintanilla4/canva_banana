import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { BatchCardActions } from './batchCardActions';
import type { FluxBatchPage } from '../../services/fluxBatchService';
import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import type { FalQueueJob } from '../../types';
import { useLocale } from '../../localization/LocaleProvider';
import { writeClipboardText } from '../../services/clipboardService';
import type { ResultCard } from '../../services/canvasAgent/transcriptTypes';
import type { AgentItemPreview } from '../../services/canvasAgent/types';
import { AgentMediaThumb } from './AgentMediaThumb';

export type ResultCardActions = {
  usePrompt: (text: string) => void;
  getPreview: (id: string) => AgentItemPreview | null;
  select: (ids: string[]) => void;
  remove: (ids: string[]) => void;
  getJob: (jobId: string) => FalQueueJob | undefined;
  getPlacedMediaIds: (jobId: string) => string[];
  subscribeJobs: (listener: () => void) => () => void;
  canUndoEdit: (editId: string) => boolean;
  undoEdit: (editId: string) => boolean;
  subscribeCanvas: (listener: () => void) => () => void;
  batch: BatchCardActions;
};

type MediaCard = Extract<ResultCard, { kind: 'media' }>;
type JobCard = Extract<ResultCard, { kind: 'job' }>;
type CanvasEditCard = Extract<ResultCard, { kind: 'canvasEdit' }>;
type BatchCard = Extract<ResultCard, { kind: 'batch' }>;
type BatchRowCard = Extract<ResultCard, { kind: 'batchRow' }>;

const BATCH_POLL_MS = 4000;
const ACTIVE_ROW_STATUSES = ['queued', 'submitting', 'submitted'] as const;

const EDIT_LABEL_KEYS: Record<CanvasEditCard['action'], { one: MessageKey; other: MessageKey }> = {
  arrange: { one: 'agent.result.edit.arrange.one', other: 'agent.result.edit.arrange.other' },
  delete: { one: 'agent.result.edit.delete.one', other: 'agent.result.edit.delete.other' },
  tidy: { one: 'agent.result.edit.tidy.one', other: 'agent.result.edit.tidy.other' },
  transform: { one: 'agent.result.edit.transform.one', other: 'agent.result.edit.transform.other' },
  reorder: { one: 'agent.result.edit.reorder.one', other: 'agent.result.edit.reorder.other' },
  duplicate: { one: 'agent.result.edit.duplicate.one', other: 'agent.result.edit.duplicate.other' },
  svgLayers: { one: 'agent.result.edit.svgLayers.one', other: 'agent.result.edit.svgLayers.other' },
  crop: { one: 'agent.result.edit.crop.one', other: 'agent.result.edit.crop.other' },
  resize: { one: 'agent.result.edit.resize.one', other: 'agent.result.edit.resize.other' },
  favorite: { one: 'agent.result.edit.favorite.one', other: 'agent.result.edit.favorite.other' },
  captureFrame: { one: 'agent.result.edit.captureFrame.one', other: 'agent.result.edit.captureFrame.other' },
  notes: { one: 'agent.result.edit.notes.one', other: 'agent.result.edit.notes.other' },
  clearStrokes: { one: 'agent.result.edit.clearStrokes.one', other: 'agent.result.edit.clearStrokes.other' },
  drawStrokes: { one: 'agent.result.edit.drawStrokes.one', other: 'agent.result.edit.drawStrokes.other' },
  boundingBoxes: { one: 'agent.result.edit.boundingBoxes.one', other: 'agent.result.edit.boundingBoxes.other' },
  videoArea: { one: 'agent.result.edit.videoArea.one', other: 'agent.result.edit.videoArea.other' },
  videoBar: { one: 'agent.result.edit.videoBar.one', other: 'agent.result.edit.videoBar.other' },
  nodes: { one: 'agent.result.edit.nodes.one', other: 'agent.result.edit.nodes.other' },
  removeBackground: { one: 'agent.result.edit.removeBackground.one', other: 'agent.result.edit.removeBackground.other' },
};

const JOB_STATUS_KEYS: Record<FalQueueJob['status'], MessageKey> = {
  IN_QUEUE: 'queue.queued',
  IN_PROGRESS: 'queue.processing',
  COMPLETED: 'common.done',
  FAILED: 'queue.failed',
};

const JOB_STATUS_TONE: Record<FalQueueJob['status'], string> = {
  IN_QUEUE: 'text-gray-400',
  IN_PROGRESS: 'text-cyan-200/80',
  COMPLETED: 'text-green-300/80',
  FAILED: 'text-red-200',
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

const describeMediaCard = ({ mediaIds, modelLabel, replacedCount: replaced = 0 }: MediaCard, t: Translate): string => {
  const count = mediaIds.length;
  if (replaced > 0) return replaced < count ? t('agent.result.media.addedReplaced', { added: count - replaced, replaced }) : t('agent.result.media.replaced', { count });
  return modelLabel ? t('agent.result.media.added', { count, model: modelLabel }) : t('agent.result.media.addedMixed', { count });
};

const MediaCardView: React.FC<{ card: MediaCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const [removed, setRemoved] = useState(false);
  const present = removed ? [] : card.mediaIds.filter(id => actions.getPreview(id));
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="mb-2 text-[11px] font-semibold text-gray-400">
        {describeMediaCard(card, t)}
      </p>
      {present.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {present.map(id => <AgentMediaThumb key={id} preview={actions.getPreview(id)} />)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => actions.select(present)} className={`${CARD_BUTTON_CLASS} bg-white/5 text-gray-200 hover:bg-white/10`}>
              {t('agent.result.media.select')}
            </button>
            <button
              type="button"
              onClick={() => { actions.remove(present); setRemoved(true); }}
              className={`${CARD_BUTTON_CLASS} text-gray-300 hover:bg-white/5`}
            >
              {t('agent.result.media.remove')}
            </button>
          </div>
        </>
      ) : (
        <p role="status" className="text-xs text-gray-500">{t('agent.result.media.removed')}</p>
      )}
    </div>
  );
};

const neverSubscribe = () => () => {};

const CanvasEditCardView: React.FC<{ card: CanvasEditCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const [undone, setUndone] = useState(false);
  const { editId } = card;
  const { canUndoEdit, subscribeCanvas } = actions;
  const canUndo = useSyncExternalStore(
    editId ? subscribeCanvas : neverSubscribe,
    useCallback(() => (editId ? canUndoEdit(editId) : false), [canUndoEdit, editId]),
  );
  const keys = EDIT_LABEL_KEYS[card.action];
  const undo = () => {
    if (editId && actions.undoEdit(editId)) setUndone(true);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
      <p className="text-xs font-semibold text-gray-300">{t(card.itemCount === 1 ? keys.one : keys.other, { count: card.itemCount })}</p>
      {undone && !canUndo ? (
        <span role="status" className="text-xs text-gray-500">{t('agent.result.edit.undone')}</span>
      ) : (
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title={canUndo ? undefined : t('agent.result.edit.stale')}
          className={`${CARD_BUTTON_CLASS} bg-white/5 text-gray-200 hover:bg-white/10 disabled:bg-transparent disabled:text-gray-600`}
        >
          {t('agent.result.edit.undo')}
        </button>
      )}
    </div>
  );
};

const isBatchActive = (batch: FluxBatchPage) => !batch.cancelRequested && ACTIVE_ROW_STATUSES.some(status => (batch.counts[status] ?? 0) > 0);

const BatchCardView: React.FC<{ card: BatchCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const { available, getBatch, cancel } = actions.batch;
  const [batch, setBatch] = useState<FluxBatchPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!available) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await getBatch(card.batchId);
        if (stopped) return;
        setBatch(next);
        setFailed(false);
        if (isBatchActive(next)) timer = setTimeout(load, BATCH_POLL_MS);
      } catch {
        if (!stopped) setFailed(true);
      }
    };
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [available, card.batchId, getBatch, refresh]);
  const counts = batch?.counts ?? {};
  const ready = counts.ready ?? 0;
  const problems = (counts.failed ?? 0) + (counts.needs_review ?? 0);
  const requestCancel = async () => {
    try {
      await cancel(card.batchId);
      setRefresh(value => value + 1);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-gray-400">
        <span>{t('agent.result.batch.title', { count: batch?.total ?? card.total })}</span>
        {batch?.cancelRequested && <span className="text-amber-200/80">{t('batch.cancelRequested')}</span>}
      </p>
      {!available ? (
        <p className="mt-1 text-xs text-gray-500">{t('agent.result.batch.desktopOnly')}</p>
      ) : (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
            <div className="h-full bg-cyan-300/70 transition-[width]" style={{ width: `${Math.round((ready / Math.max(1, batch?.total ?? card.total)) * 100)}%` }} />
          </div>
          <p role="status" className="mt-1.5 text-xs text-gray-300">
            {t('agent.result.batch.progress', { ready, total: batch?.total ?? card.total })}
            {problems > 0 && <span className="ml-2 text-amber-200">{t('agent.result.batch.problems', { count: problems })}</span>}
          </p>
          {failed && <p className="mt-1 text-xs text-red-200">{t('batch.actionFailed')}</p>}
          {batch && isBatchActive(batch) && (
            <button type="button" onClick={() => void requestCancel()} className={`${CARD_BUTTON_CLASS} mt-2 text-gray-300 hover:bg-white/5`}>
              {t('batch.cancel')}
            </button>
          )}
        </>
      )}
    </div>
  );
};

const downloadFile = (file: File) => {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const BatchRowCardView: React.FC<{ card: BatchRowCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const { available, readImage, getRow, place } = actions.batch;
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'working' | 'added' | 'changed' | 'downloaded' | 'failed'>('idle');
  useEffect(() => {
    if (!available) return undefined;
    let url: string | null = null;
    let stopped = false;
    readImage(card.batchId, { id: card.rowId, sourceRow: card.sourceRow }).then(file => {
      if (stopped) return;
      url = URL.createObjectURL(file);
      setPreview(url);
    }, () => {});
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [available, card.batchId, card.rowId, card.sourceRow, readImage]);
  const run = async (action: () => Promise<'added' | 'changed' | 'downloaded'>) => {
    setStatus('working');
    try {
      setStatus(await action());
    } catch {
      setStatus('failed');
    }
  };
  const addToCanvas = () => run(async () => (await place(card.batchId, await getRow(card.batchId, card.rowId)) ? 'added' : 'changed'));
  const download = () => run(async () => {
    downloadFile(await readImage(card.batchId, { id: card.rowId, sourceRow: card.sourceRow }));
    return 'downloaded';
  });
  const message = status === 'added' ? t('batch.added') : status === 'changed' ? t('batch.canvasChanged')
    : status === 'downloaded' ? t('batch.downloaded') : status === 'failed' ? t('batch.actionFailed') : null;
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="mb-2 text-[11px] font-semibold text-gray-400">{t('batch.row', { count: card.sourceRow })}</p>
      {!available ? (
        <p className="text-xs text-gray-500">{t('agent.result.batch.desktopOnly')}</p>
      ) : (
        <>
          {preview && <img src={preview} alt="" className="mb-2 h-16 w-16 rounded-md border border-white/10 object-cover" />}
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={status === 'working'} onClick={() => void addToCanvas()} className={`${CARD_BUTTON_CLASS} bg-white/5 text-gray-200 hover:bg-white/10`}>
              {t('batch.add')}
            </button>
            <button type="button" disabled={status === 'working'} onClick={() => void download()} className={`${CARD_BUTTON_CLASS} text-gray-300 hover:bg-white/5`}>
              {t('agent.result.batch.download')}
            </button>
          </div>
          {message && <p role="status" className="mt-1.5 text-xs text-gray-400">{message}</p>}
        </>
      )}
    </div>
  );
};

const JobCardView: React.FC<{ card: JobCard; actions: ResultCardActions }> = ({ card, actions }) => {
  const { t } = useLocale();
  const { getJob, subscribeJobs, getPlacedMediaIds } = actions;
  const readJob = useCallback(() => getJob(card.jobId), [card.jobId, getJob]);
  const job = useSyncExternalStore(subscribeJobs, readJob);
  const placedIds = useSyncExternalStore(subscribeJobs, useCallback(() => getPlacedMediaIds(card.jobId).join(' '), [card.jobId, getPlacedMediaIds]));
  const present = placedIds ? placedIds.split(' ').filter(id => actions.getPreview(id)) : [];
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-gray-400">
        <span className="truncate">{card.modelLabel}</span>
        <span role="status" className={job ? JOB_STATUS_TONE[job.status] : 'text-gray-500'}>
          {job ? t(JOB_STATUS_KEYS[job.status]) : t('agent.result.job.gone')}
        </span>
      </p>
      {job?.status === 'FAILED' && job.error && <p className="mt-1 line-clamp-2 text-xs text-red-200/80">{job.error}</p>}
      {present.length > 0 && (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {present.map(id => <AgentMediaThumb key={id} preview={actions.getPreview(id)} />)}
          </div>
          <button type="button" onClick={() => actions.select(present)} className={`${CARD_BUTTON_CLASS} mt-2 bg-white/5 text-gray-200 hover:bg-white/10`}>
            {t('agent.result.media.select')}
          </button>
        </>
      )}
    </div>
  );
};

export const ChatResultCard: React.FC<{ card: ResultCard; actions: ResultCardActions }> = ({ card, actions }) => {
  switch (card.kind) {
    case 'promptDraft':
      return <PromptDraftView card={card} actions={actions} />;
    case 'media':
      return <MediaCardView card={card} actions={actions} />;
    case 'job':
      return <JobCardView card={card} actions={actions} />;
    case 'canvasEdit':
      return <CanvasEditCardView card={card} actions={actions} />;
    case 'batch':
      return <BatchCardView card={card} actions={actions} />;
    case 'batchRow':
      return <BatchRowCardView card={card} actions={actions} />;
    default:
      return null;
  }
};
