import { Type } from '@earendil-works/pi-ai';
import type { FalQueueJob } from '../../../types';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { collectGenerationInputIds } from '../runInputsDigest';
import { runPaidTool } from './paidRun';

const MAX_WAIT_JOBS = 4;
const MAX_WAIT_SECONDS = 120;
const DEFAULT_WAIT_SECONDS = 60;
const POLL_MS = 1000;
const PLACING_MS = 30_000;
const STILL_RUNNING = 'running' as const;

const isFinished = (job: FalQueueJob | undefined) => !job || job.status === 'COMPLETED' || job.status === 'FAILED';

const isPlacing = (host: CanvasAgentHost, jobId: string) => (
  host.getJob(jobId)?.status === 'COMPLETED' && host.isAwaitingPlacement(jobId)
);

export const describeJob = (host: CanvasAgentHost, jobId: string) => {
  const job = host.getJob(jobId);
  const placedMediaIds = host.getPlacedMediaIds(jobId);
  if (!job) return placedMediaIds.length ? { jobId, status: 'COMPLETED', placedMediaIds } : { jobId, status: 'unknown' };
  return {
    jobId,
    status: job.status,
    model: host.describeModel(job.modelId, job.modelLabel),
    ...(placedMediaIds.length ? { placedMediaIds } : {}),
    ...(isPlacing(host, jobId) ? { note: 'The job finished, but its result is not on the canvas yet. It may still be downloading: call wait_for_jobs once more before telling the user.' } : {}),
    ...(job.error ? { error: job.error.slice(0, 200) } : {}),
  };
};

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>(resolve => {
  const timer = setTimeout(done, ms);
  function done() {
    clearTimeout(timer);
    signal?.removeEventListener('abort', done);
    resolve();
  }
  signal?.addEventListener('abort', done, { once: true });
});

export const waitForJobsTool = defineTool({
  name: 'wait_for_jobs',
  toolClass: 'read',
  description: 'Wait until the given generation jobs finish, or until the timeout passes. Returns each job with its status and the media ids it placed on the canvas.',
  parameters: Type.Object({
    jobIds: Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_WAIT_JOBS }),
    timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: MAX_WAIT_SECONDS })),
  }),
  run: async ({ jobIds, timeoutSeconds = DEFAULT_WAIT_SECONDS }, { host, signal }) => {
    const deadline = Date.now() + timeoutSeconds * 1000;
    const isStillPlacing = (jobId: string) => isPlacing(host, jobId) && Date.now() - (host.getJob(jobId)?.updatedAt ?? 0) < PLACING_MS;
    const allFinished = () => jobIds.every(jobId => isFinished(host.getJob(jobId)) && !isStillPlacing(jobId));
    while (!allFinished() && Date.now() < deadline && !signal?.aborted) {
      await sleep(Math.min(POLL_MS, Math.max(0, deadline - Date.now())), signal);
    }
    return { result: { finished: allFinished(), jobs: jobIds.map(jobId => describeJob(host, jobId)) } };
  },
});

export const retryJobTool = defineTool({
  name: 'retry_job',
  toolClass: 'paid',
  description: 'Run a failed generation job again with its original inputs. The user approves the cost first.',
  parameters: Type.Object({
    jobId: Type.String({ maxLength: 128 }),
  }),
  run: ({ jobId }, context) => runPaidTool(async () => {
    const { host } = context;
    const job = host.getJob(jobId);
    if (!job) throw new AgentToolError('unknown_job', 'That job id is not in the queue. Call list_jobs.', { jobId });
    if (job.status !== 'FAILED' || !job.retryInputs) {
      throw new AgentToolError('not_retryable', 'Only failed jobs with saved inputs can be retried.', { status: job.status });
    }
    const isVideo = job.retryInputs.modelMode === 'video';
    const inputIds = collectGenerationInputIds(job.retryInputs);
    const fingerprint = () => JSON.stringify([host.getJob(jobId)?.status ?? 'missing', host.getItemsSignature(inputIds)]);
    return {
      summary: { tool: 'retry_job', toolClass: 'paid', modelLabel: host.describeModel(job.modelId, job.modelLabel), mode: isVideo ? 'video' : 'image', prompt: job.prompt, inputIds: [], details: [] },
      fingerprint,
      waitFor: isVideo ? 'queued' : 'placed',
      start: async observer => {
        const retry = host.retryJob(jobId, observer);
        const early = await Promise.race([retry, Promise.resolve(STILL_RUNNING)]);
        if (early === false) return;
        observer.onJobQueued?.(jobId);
        await retry;
      },
    };
  }, context),
});

export const jobTools = [waitForJobsTool, retryJobTool];
