import { useLocale } from '../localization/LocaleProvider';
import { localizeModelStatus } from '../localization/modelUiCopy';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FalQueueJob } from '../types';
import { isSuppressedFalLogMessage } from '../services/falConstants';
import { getBlindTestModelLabel, getOpenSourceAliasLabel, type BlindTestMapping } from '../services/blindTestService';
import { getFalModelLabel, isFalModelId } from '../services/modelConfig';
import { getSeedream55ModelProvider } from '../services/seedream55Config';
import { getSeedance2VolcengineModelCapabilities } from '../services/volcengineModels';
import { getJimengCanvasResumeId } from '../services/jimengCanvasRecovery';
import { ChevronDownIcon, QueueIcon, RerunIcon } from './Icons';
import { Tooltip } from './Tooltip';
import type { MessageKey } from '../../../localization/index.mjs';

interface FalQueuePanelProps {
  jobs: FalQueueJob[];
  onDismiss: (jobId: string) => void;
  onRetry: (jobId: string) => boolean | Promise<boolean>;
  blindTestEnabled: boolean;
  openSourceAliasEnabled: boolean;
  blindTestMapping: BlindTestMapping;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  nodePanePlace?: { bottom: string; right: string };
}

const statusStyles: Record<FalQueueJob['status'], string> = {
  IN_QUEUE: 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/40',
  IN_PROGRESS: 'bg-blue-500/20 text-blue-300 border border-blue-500/40',
  COMPLETED: 'bg-green-500/20 text-green-300 border border-green-500/40',
  FAILED: 'bg-red-500/20 text-red-300 border border-red-500/40',
};

const statusLabels: Record<FalQueueJob['status'], MessageKey> = {
  IN_QUEUE: 'queue.queued',
  IN_PROGRESS: 'queue.processing',
  COMPLETED: 'common.done',
  FAILED: 'queue.failed',
};

const phaseLabels: Record<NonNullable<FalQueueJob['phase']>, MessageKey> = {
  uploading: 'queue.uploading',
  submitting: 'queue.submitting',
  queued: 'queue.queued',
  processing: 'queue.processing',
  downloading: 'queue.downloading',
  completed: 'common.done',
  failed: 'queue.failed',
}; // User-facing queue phase labels.

const getProviderLabel = ({ provider, retryInputs }: FalQueueJob): string => {
  if (provider === 'volcengine') {
    return getSeedance2VolcengineModelCapabilities(retryInputs?.volcengineOptions?.seedance2VolcengineModel).provider.toUpperCase();
  }
  if (provider === 'jimeng') {
    return 'JIMENG';
  }
  if (provider === 'tokenhub') {
    return 'TOKENHUB';
  }
  return 'FAL'; // Google jobs do not use this queue today, but keep the fallback readable.
};

export const FalQueuePanel: React.FC<FalQueuePanelProps> = ({
  jobs,
  onDismiss,
  onRetry,
  blindTestEnabled,
  openSourceAliasEnabled,
  blindTestMapping,
  collapsed,
  onCollapsedChange,
  nodePanePlace,
}) => {
  const { locale, t } = useLocale();
  const modelStatus = (source: string) => locale === 'en' ? source : localizeModelStatus(source, t);
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const startsCollapsed = nodePanePlace !== undefined;
  const isCollapsed = collapsed ?? localCollapsed;
  const setIsCollapsed = useCallback((next: boolean) => {
    setLocalCollapsed(next);
    onCollapsedChange?.(next);
  }, [onCollapsedChange]);
  const [retryingJobIds, setRetryingJobIds] = useState<ReadonlySet<string>>(() => new Set());
  const jobsRef = useRef(jobs); // Tracks latest rows during async retry cleanup.
  const hasActiveJob = jobs.some(job => job.status === 'IN_QUEUE' || job.status === 'IN_PROGRESS'); // Active jobs should keep progress visible.
  const unlockRetry = (jobId: string) => {
    setRetryingJobIds(prev => {
      const next = new Set(prev);
      next.delete(jobId);
      return next.size === prev.size ? prev : next;
    });
  };
  const isFailedJob = (jobId: string) => {
    const job = jobsRef.current.find(candidate => candidate.id === jobId);
    return job?.status === 'FAILED';
  };

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  useEffect(() => {
    if (jobs.length === 0 || hasActiveJob) {
      setIsCollapsed(startsCollapsed);
    }
  }, [hasActiveJob, jobs.length, setIsCollapsed, startsCollapsed]);

  useEffect(() => {
    setRetryingJobIds(prev => {
      const failedJobIds = new Set(jobs.filter(job => job.status === 'FAILED').map(job => job.id));
      const next = new Set([...prev].filter(jobId => failedJobIds.has(jobId)));
      return next.size === prev.size ? prev : next;
    });
  }, [jobs]); // Clear retry locks after the row leaves failed state.

  if (jobs.length === 0) {
    return null;
  }

  // Keep the latest requests at the top so users can watch active generations.
  const sortedJobs = [...jobs].sort((a, b) => b.createdAt - a.createdAt);
  const hasFailedJob = jobs.some(job => job.status === 'FAILED');
  const badgeStyle = hasFailedJob ? 'bg-red-500 text-white' : hasActiveJob ? 'bg-blue-500 text-white' : 'bg-[#4b5563] text-gray-100';
  const jobCountLabel = t(jobs.length === 1 ? 'queue.job' : 'queue.jobs', { count: jobs.length });

  if (isCollapsed && nodePanePlace) {
    return (
      <aside className="absolute z-20 flex" style={nodePanePlace} data-node-obstacle>
        <Tooltip label={t('queue.heading')} detail={jobCountLabel} placement="left">
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            aria-label={t('queue.expand')}
            aria-expanded={false}
            className="relative flex size-[32px] items-center justify-center rounded-[8px] border border-[#343a44] bg-[#15181e]/95 text-gray-200 transition-colors hover:bg-[#252a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70"
          >
            <QueueIcon className="size-[15px]" aria-hidden="true" />
            <span className={`absolute -right-[5px] -top-[5px] flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-[4px] text-[10px] font-semibold leading-none tabular-nums ${badgeStyle}`} data-testid="queue-count">
              {jobs.length}
            </span>
          </button>
        </Tooltip>
      </aside>
    );
  }

  if (isCollapsed) {
    return (
      <aside className="absolute bottom-28 right-4 z-20 w-80 max-w-[calc(100vw-2rem)]">
        <div className="rounded-lg border border-gray-700/60 bg-gray-900/80 p-3 shadow-2xl backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-xs font-semibold uppercase tracking-wide text-gray-300">{t('queue.heading')}</h2>
              <span className="text-xs text-gray-400">{jobCountLabel}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              aria-label={t('queue.expand')}
              aria-expanded={false}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gray-700/70 text-gray-300 transition-colors hover:border-gray-500 hover:text-gray-100"
            >
              <ChevronDownIcon className="h-3 w-3 rotate-180" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="absolute bottom-28 right-4 z-20 w-80 max-w-[calc(100vw-2rem)]" style={nodePanePlace} data-node-obstacle={startsCollapsed || undefined}>
      <div className="rounded-lg border border-gray-700/60 bg-gray-900/80 p-3 shadow-2xl backdrop-blur-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-xs font-semibold uppercase tracking-wide text-gray-300">{t('queue.heading')}</h2>
            <span className="text-xs text-gray-400">{jobCountLabel}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            aria-label={t('queue.collapse')}
            aria-expanded={true}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-gray-700/70 text-gray-300 transition-colors hover:border-gray-500 hover:text-gray-100"
          >
            <ChevronDownIcon className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        <ul className="max-h-[calc(100dvh-13rem)] space-y-2 overflow-y-auto pr-1" style={nodePanePlace && { maxHeight: `calc(100dvh - 9.5rem - ${nodePanePlace.bottom})` }}>
          {sortedJobs.map(job => {
            const isRetrying = retryingJobIds.has(job.id);
            const blindSeedream = blindTestEnabled && Boolean(getSeedream55ModelProvider(job.modelId));
            const lastLog = blindSeedream ? undefined : [...job.logs].reverse().find(log => !isSuppressedFalLogMessage(log));
            const phaseMessage = blindSeedream && (job.phase === 'submitting' || job.phase === 'queued') ? undefined : job.phaseMessage;
            const displayModelLabel = (() => {
              if (job.provider !== 'fal' && !blindSeedream) {
                return job.modelLabel;
              }
              if (!blindTestEnabled && !openSourceAliasEnabled) {
                return job.modelLabel;
              }
              if (!isFalModelId(job.modelId)) {
                return job.modelLabel;
              }
              const baseLabel = getFalModelLabel(job.modelId);
              const suffix = job.modelLabel.startsWith(baseLabel) ? job.modelLabel.slice(baseLabel.length) : '';
              if (blindTestEnabled) {
                return `${getBlindTestModelLabel(job.modelId, blindTestMapping)}${suffix}`;
              }
              const alias = getOpenSourceAliasLabel(job.modelId);
              if (alias) {
                return `${alias}${suffix}`;
              }
              return job.modelLabel;
            })();
            return (
              <li key={job.id} className="bg-gray-800/70 rounded-md border border-gray-700/50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-100 font-medium leading-snug break-words">
                      {displayModelLabel}
                    </p>
                    {job.requestId && (
                      <p className="text-[11px] text-gray-400 mt-1 break-all">
                        {t('queue.generationId')} {job.requestId}
                      </p>
                    )}
                    {!blindSeedream && (
                      <p className="text-[10px] uppercase tracking-wide text-gray-500 mt-1">
                        {job.provider === 'qianwen' ? t('model.happyWan.qianwen') : getProviderLabel(job)}
                      </p>
                    )}
                  </div>
                  <span className={`text-[11px] px-2 py-1 rounded-full whitespace-nowrap ${statusStyles[job.status]}`}>
                    {t(job.phase ? phaseLabels[job.phase] : statusLabels[job.status])}
                  </span>
                </div>
                {phaseMessage && (
                  <p className="text-[11px] text-gray-300 mt-2 leading-snug">
                    {modelStatus(phaseMessage)}
                  </p>
                )}
                {lastLog && (
                  <p className="text-[11px] text-gray-300 mt-2 leading-snug">
                    {modelStatus(lastLog)}
                  </p>
                )}
                {job.error && !blindSeedream && (
                  <p className="text-[11px] text-red-300 mt-2 leading-snug">
                    {modelStatus(job.error)}
                  </p>
                )}
                {job.status === 'COMPLETED' && job.outputUrl && (
                  <a
                    href={job.outputUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-blue-300 hover:text-blue-200 transition-colors block mt-2 break-all"
                  >
                    {t('queue.open')}
                  </a>
                )}
                {job.status === 'COMPLETED' && job.description && (
                  <p className="text-[11px] text-gray-300 mt-2 leading-snug">
                    {modelStatus(job.description)}
                  </p>
                )}
                {(job.status === 'COMPLETED' || job.status === 'FAILED') && (
                  <div className="mt-2 flex items-center gap-3">
                    {job.retryInputs && (job.status === 'FAILED' || getJimengCanvasResumeId(job)) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRetryingJobIds(prev => new Set(prev).add(job.id));
                          void (async () => {
                            try {
                              const retryStarted = await onRetry(job.id);
                              if (!retryStarted || isFailedJob(job.id) || job.status === 'COMPLETED') {
                                unlockRetry(job.id);
                              }
                            } catch (error) {
                              console.error(error);
                              unlockRetry(job.id);
                            }
                          })();
                        }}
                        disabled={isRetrying}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-300 transition-colors hover:text-blue-200 disabled:cursor-not-allowed disabled:text-gray-500"
                      >
                        <RerunIcon className="h-3 w-3" aria-hidden="true" />
                        {t(getJimengCanvasResumeId(job) ? 'queue.resumeHere' : 'common.retry')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDismiss(job.id)}
                      className="text-[11px] text-gray-400 transition-colors hover:text-gray-200"
                    >
                      {t('common.dismiss')}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
};
