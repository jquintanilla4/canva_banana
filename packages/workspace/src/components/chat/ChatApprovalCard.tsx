import React, { useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { getChainNote } from '../../services/nodeGraph/chainSchedule';
import type { ApprovalBlock, ApprovalEntry, ApprovalStep, ReplaceCanvasSummary } from '../../services/canvasAgent/transcriptTypes';
import type { AgentItemPreview } from '../../services/canvasAgent/types';
import { AgentMediaThumb } from './AgentMediaThumb';
import { getApprovalDescription, getApprovalTitle, getConfirmLabel } from './agentToolLabels';

const resolutionLabel = (resolution: string) => (resolution.toLowerCase() === '4k' ? '4K' : resolution);

const DRAFT_RENDER_KEYS = {
  render: 'agent.approval.draft.render',
  resume: 'agent.approval.draft.resume',
  restore: 'agent.approval.draft.restore',
} as const;

export type ApprovalCardActions = {
  decide: (requestId: string, decision: 'approved' | 'denied') => boolean;
  getPreview: (id: string) => AgentItemPreview | null;
};

const LONG_PROMPT_CHARS = 220;

const describeReplacement = ({ source, fileName, savedAt }: ReplaceCanvasSummary, t: ReturnType<typeof useLocale>['t'], locale: string): string => {
  switch (source) {
    case 'backup': return t('agent.approval.replace.backup', { name: fileName ?? '', date: savedAt ? new Date(savedAt).toLocaleString(locale) : '' });
    case 'empty': return fileName ? t('agent.approval.replace.close', { name: fileName }) : t('agent.approval.replace.closeUntitled');
    case 'file': return t('agent.approval.replace.file');
  }
};

const StatusLine: React.FC<{ entry: ApprovalEntry; title: string }> = ({ entry, title }) => {
  const { t } = useLocale();
  const statusText = entry.auto ? t('agent.approval.auto')
    : entry.status === 'approved' ? t('agent.approval.approved')
      : entry.status === 'denied' ? t('agent.approval.denied')
        : t('agent.approval.expired');
  const tone = entry.status === 'approved' ? 'text-cyan-200/80' : entry.status === 'denied' ? 'text-amber-200/80' : 'text-gray-500';
  return (
    <p className="flex min-w-0 items-center gap-1.5 pl-1 text-xs text-gray-400">
      <span className={tone}>{statusText}</span>
      <span className="truncate">{entry.summary.modelLabel ? t('agent.approval.titleWithModel', { title, model: entry.summary.modelLabel }) : title}</span>
    </p>
  );
};

const ApprovalSteps: React.FC<{ steps: readonly ApprovalStep[]; blocked?: readonly ApprovalBlock[]; bypassed?: readonly string[]; getPreview: ApprovalCardActions['getPreview'] }> = ({ steps, blocked = [], bypassed = [], getPreview }) => {
  const { t } = useLocale();
  const canRunTogether = steps.some(({ fromSteps }, index) => index > 0 && !fromSteps.includes(index));
  return (
    <>
      <p className="text-xs leading-5 text-gray-400">{t(getChainNote(steps.map(({ free }) => free === true), canRunTogether))}</p>
      <ol className="mt-1.5 space-y-2" aria-label={t('nodes.chain.steps')}>
        {steps.map(({ name, modelLabel, details, prompt, inputIds, fromSteps, free }, index) => (
          <li key={index} className="flex gap-2 text-sm leading-5 text-gray-200">
            <span className="w-4 shrink-0 text-right text-xs leading-5 tabular-nums text-gray-500">{index + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{name}{modelLabel && <span className="font-normal text-gray-400"> · {modelLabel}</span>}{free && <span className="ml-1.5 rounded bg-emerald-400/10 px-1.5 py-px text-xs font-medium text-emerald-200">{t('nodes.chain.free')}</span>}</p>
              {details.length > 0 && <p className="break-words text-xs leading-4 text-gray-400">{details.join(' · ')}</p>}
              {prompt?.trim() && <p className="line-clamp-2 break-words text-xs leading-4 text-gray-300" title={prompt}>{prompt}</p>}
              {(inputIds.length > 0 || fromSteps.length > 0) && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {inputIds.map(id => <AgentMediaThumb key={id} preview={getPreview(id)} size="sm" />)}
                  {fromSteps.map(step => <span key={step} className="text-xs text-gray-400">{t('nodes.chain.fromStep', { step })}</span>)}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {blocked.length > 0 && (
        <div className="mt-2 border-t border-white/10 pt-2 text-xs leading-4">
          <p className="text-gray-400">{t('nodes.chain.blocked', { count: blocked.length })}</p>
          {blocked.map(({ name, reason }, index) => <p key={index} className="mt-1 break-words text-gray-300">{name}. <span className="text-amber-200/90">{reason}</span></p>)}
        </div>
      )}
      {bypassed.length > 0 && (
        <div className="mt-2 border-t border-white/10 pt-2 text-xs leading-4">
          <p className="text-gray-400">{t('nodes.chain.bypassed', { count: bypassed.length })}</p>
          {bypassed.map((name, index) => <p key={index} className="mt-1 break-words text-gray-300">{name}</p>)}
        </div>
      )}
    </>
  );
};

export const ChatApprovalCard: React.FC<{ entry: ApprovalEntry; actions: ApprovalCardActions }> = ({ entry, actions }) => {
  const { locale, t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const { summary } = entry;
  const title = getApprovalTitle(summary.tool, t, summary.outputCount);
  if (entry.status !== 'pending') return <StatusLine entry={entry} title={title} />;
  const destructive = summary.toolClass === 'destructive' && summary.tool !== 'open_canvas_file';
  const prompt = summary.prompt ?? '';
  const isLong = prompt.length > LONG_PROMPT_CHARS;
  const description = getApprovalDescription(summary.tool, summary.outputCount ?? 0, t);
  return (
    <section
      aria-label={title}
      className={`rounded-lg border px-3 py-3 ${destructive ? 'border-red-300/30 bg-red-400/[0.06]' : 'border-amber-200/30 bg-amber-200/[0.05]'}`}
    >
      <header className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-100">{title}</h3>
        {summary.modelLabel && <span className="truncate text-xs text-gray-400">{summary.modelLabel}</span>}
      </header>
      {description && <p className="text-sm leading-6 text-gray-200">{description}</p>}
      {prompt && (
        <>
          <p className={`whitespace-pre-wrap break-words text-sm leading-6 text-gray-200 ${isLong && !expanded ? 'line-clamp-3' : ''}`}>{prompt}</p>
          {isLong && (
            <button type="button" onClick={() => setExpanded(prev => !prev)} className="mt-0.5 text-xs text-gray-400 hover:text-gray-200">
              {expanded ? t('agent.result.showLess') : t('agent.result.showMore')}
            </button>
          )}
        </>
      )}
      {summary.inputIds.length > 0 && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] text-gray-500">{t('agent.approval.inputs', { count: summary.inputIds.length })}</p>
          <div className="flex flex-wrap gap-1.5">
            {summary.inputIds.slice(0, 8).map(id => <AgentMediaThumb key={id} preview={actions.getPreview(id)} size="sm" />)}
          </div>
        </div>
      )}
      {summary.steps && <ApprovalSteps steps={summary.steps} blocked={summary.blocked} bypassed={summary.bypassed} getPreview={actions.getPreview} />}
      {summary.batch && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {[
            [t('agent.approval.batch.file'), summary.batch.fileName],
            [t('agent.approval.batch.column'), summary.batch.column],
            [t('agent.approval.batch.rows'), String(summary.batch.rows)],
            ...(summary.batch.aspectRatio ? [[t('agent.approval.batch.aspectRatio'), summary.batch.aspectRatio]] : []),
            ...(summary.batch.resolution ? [[t('agent.approval.batch.resolution'), summary.batch.resolution.toUpperCase()]] : []),
          ].map(([key, value]) => (
            <React.Fragment key={key}>
              <dt className="text-gray-500">{key}</dt>
              <dd className="truncate text-gray-300">{value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {summary.warning === 'may_be_charged_twice' && <p className="mt-2 text-xs text-amber-200">{t('batch.unknownWarning')}</p>}
      {summary.draftRender && (
        <p className={`mt-2 text-xs ${summary.draftRender.action === 'render' ? 'text-amber-200' : 'text-gray-300'}`}>
          {t(DRAFT_RENDER_KEYS[summary.draftRender.action], { resolution: resolutionLabel(summary.draftRender.resolution) })}
        </p>
      )}
      {summary.replaceCanvas && (
        <div className="space-y-1 text-sm leading-6 text-gray-200">
          <p>{describeReplacement(summary.replaceCanvas, t, locale)}</p>
          {summary.replaceCanvas.safetyCopy && <p className="text-xs text-amber-200">{t('backups.safetyCopy')}</p>}
          {summary.replaceCanvas.originalCopy && <p className="text-xs text-amber-200">{t('backups.originalCopy')}</p>}
          {summary.replaceCanvas.nodesRunning && <p className="text-xs text-amber-200">{t('agent.approval.replace.nodesRunning')}</p>}
          <p className="text-xs text-red-200">{t('agent.approval.replace.safety')}</p>
        </div>
      )}
      {summary.details.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {summary.details.map(detail => (
            <React.Fragment key={detail.key}>
              <dt className="text-gray-500">{detail.key}</dt>
              <dd className="truncate text-gray-300">{detail.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => actions.decide(entry.requestId, 'approved')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-colors ${destructive ? 'bg-red-600 hover:bg-red-500' : 'bg-green-600 hover:bg-green-500'}`}
        >
          {getConfirmLabel(summary.tool, t, summary.outputCount)}
        </button>
        <button
          type="button"
          onClick={() => actions.decide(entry.requestId, 'denied')}
          className="rounded-md px-3 py-1.5 text-xs font-semibold text-gray-300 transition-colors hover:bg-white/5"
        >
          {t('agent.approval.decline')}
        </button>
      </div>
    </section>
  );
};
