import { englishMessage, renderUiMessage } from '../../../localization/uiMessage';
import type { GenerationRunObserver } from '../../../hooks/useGeneration';
import type { CanvasMediaType, GenerationPlacedPayload } from '../../../types';
import { findUnknownIds } from '../canvasItems';
import type { ApprovalSummary, ResultCard } from '../transcriptTypes';
import type { AgentMode, AgentSettingsControl, CanvasAgentHost, CanvasAgentSnapshot } from '../types';
import { AgentToolError, type AgentToolContext, type AgentToolOutcome } from './defineTool';
import { getEditSizeChanges } from '../editOutputSize';
import { IDEOGRAM_46_MAX_2K_AREA } from '../../ideogram46Config';
import { findInputModeControl, getInputModeChange, turnsStartFrameIntoReference, type VideoInputs } from '../videoInputMode';
import { applyModelAndMode, applySettingChanges, type SettingChange } from './settingsTools';

export const PLACEMENT_WAIT_MS = 180_000;
export const QUEUE_WAIT_MS = 60_000;
export const MAX_DETAILS = 20;

export type WaitFor = 'placed' | 'queued';

export type GenerationRunResult =
  | { status: 'placed'; mediaIds: string[]; mediaType: CanvasMediaType; modelLabel?: string; modelId?: string; jobId?: string }
  | { status: 'submitted'; jobId: string }
  | { status: 'running'; mediaIds: string[]; jobId?: string }
  | { status: 'failed'; message: string; mediaIds: string[]; jobId?: string; refusal?: AgentToolError }
  | { status: 'not_started' };

export type PreparedPaidRun = {
  summary: ApprovalSummary;
  fingerprint: () => string;
  waitFor: WaitFor;
  start: (observer: GenerationRunObserver) => Promise<unknown>;
  changedMessage?: string;
  extras?: Record<string, unknown>;
};

export type SettingOutcome = { applied: SettingChange[]; unsupported: unknown[] };

export const runFingerprint = (snapshot: CanvasAgentSnapshot, runInputs = '') => JSON.stringify({
  prompt: snapshot.prompt,
  provider: snapshot.provider,
  mode: snapshot.mode,
  model: snapshot.selectedModelId,
  settings: snapshot.settings.map(control => [control.id, control.value]),
  selection: snapshot.selection,
  happyWanAction: snapshot.generation.happyWanAction,
  runInputs,
});

export const activeModelLabel = (host: CanvasAgentHost, snapshot: CanvasAgentSnapshot) => (
  host.getModelOptions(snapshot.mode).find(option => option.value === snapshot.selectedModelId)?.label ?? snapshot.selectedModelId
);

export const buildApprovalSummary = (host: CanvasAgentHost, snapshot: CanvasAgentSnapshot, toolName: string, options: { includePrompt?: boolean } = {}): ApprovalSummary => ({
  tool: toolName,
  toolClass: 'paid',
  modelLabel: activeModelLabel(host, snapshot),
  mode: snapshot.mode,
  ...(options.includePrompt === false ? {} : { prompt: snapshot.prompt }),
  inputIds: [...snapshot.selection.selectedIds, ...(snapshot.selection.tailFrameId ? [snapshot.selection.tailFrameId] : [])],
  details: host.getSettingsDisplay().slice(0, MAX_DETAILS),
});

export const settingExtras = ({ applied, unsupported }: SettingOutcome) => ({
  ...(applied.length ? { appliedSettings: applied } : {}),
  ...(unsupported.length ? { unsupportedSettings: unsupported } : {}),
});

export const assertKnownIds = (host: CanvasAgentHost, ids: readonly string[]) => {
  const unknownIds = findUnknownIds(host.getSnapshot().items, ids);
  if (unknownIds.length > 0) throw new AgentToolError('unknown_item', 'Some ids are not on the canvas. Call list_items to get current ids.', { unknownIds });
};

export const assertFal = (host: CanvasAgentHost) => {
  if (host.getSnapshot().provider !== 'fal') throw new AgentToolError('unsupported_provider', 'The assistant can only generate with the FAL provider.');
};

export const assertReady = (host: CanvasAgentHost, details: Record<string, unknown> = {}) => {
  const snapshot = host.getSnapshot();
  if (!snapshot.generation.ready) {
    throw new AgentToolError('not_ready', snapshot.generation.blockedReason ?? 'The prompt bar cannot generate with these inputs.', details);
  }
  return snapshot;
};

export type ImageToolMode = 'create' | 'edit' | 'upsample';

export type PromptBarSetup = {
  mode: AgentMode;
  modelId?: string;
  selectIds: string[];
  lastFrameId?: string;
  prompt?: string;
  settings?: SettingChange[];
  videoInputs?: VideoInputs;
  imageToolMode?: ImageToolMode;
  matchSizeOf?: string;
};

const CREATE_MODE_NAMES = ['create', 'create / edit'];
const UPSAMPLE_MODE_NAMES = ['upsample', 'upscale'];

const findOptionByNames = (control: AgentSettingsControl, names: readonly string[]) => control.options.find(option => (
  !option.disabled && (names.includes(option.value.toLowerCase()) || names.includes(option.label.toLowerCase()))
))?.value;

const applyImageToolMode = async (host: CanvasAgentHost, { imageToolMode, settings = [] }: PromptBarSetup) => {
  if (!imageToolMode) return { applied: [], unsupported: [], remaining: settings };
  const snapshot = host.getSnapshot();
  const modeControl = snapshot.settings.find(control => (
    findOptionByNames(control, CREATE_MODE_NAMES) !== undefined
    && findOptionByNames(control, UPSAMPLE_MODE_NAMES) !== undefined
  ));
  if (!modeControl) return { applied: [], unsupported: [], remaining: settings };
  const requested = settings.filter(change => change.control === modeControl.id);
  if (requested.length > 0) {
    const outcome = await applySettingChanges(host, requested);
    return { ...outcome, remaining: settings.filter(candidate => !requested.includes(candidate)) };
  }
  const createValue = findOptionByNames(modeControl, CREATE_MODE_NAMES);
  const upsampleValue = findOptionByNames(modeControl, UPSAMPLE_MODE_NAMES);
  const targetValue = imageToolMode === 'upsample'
    ? upsampleValue
    : imageToolMode === 'edit'
      ? (modeControl.value === upsampleValue ? createValue : modeControl.value)
      : createValue;
  if (!targetValue || targetValue === modeControl.value) {
    return { applied: [], unsupported: [], remaining: settings };
  }
  const outcome = await applySettingChanges(host, [{ control: modeControl.id, value: targetValue }]);
  return { ...outcome, remaining: settings };
};

const applyInputMode = async (host: CanvasAgentHost, { videoInputs, settings = [] }: PromptBarSetup) => {
  const snapshot = host.getSnapshot();
  const modeControl = videoInputs && findInputModeControl(snapshot.settings);
  const requested = settings.filter(change => change.control === modeControl?.id);
  if (modeControl && requested.some(change => turnsStartFrameIntoReference(modeControl, change.value, videoInputs, snapshot.items))) {
    throw new AgentToolError('start_frame_conflict', `With ${modeControl.id} set to reference, the picture in firstFrameId would only be a loose reference and the video would not start from it. Leave that setting out to start from the picture. If the user asked for a reference instead, pass the picture in referenceIds.`);
  }
  const change = videoInputs ? getInputModeChange(snapshot.settings, videoInputs, snapshot.items) : null;
  const changes = requested.length > 0 ? requested : change ? [change] : [];
  const outcome = await applySettingChanges(host, changes);
  return { ...outcome, remaining: settings.filter(candidate => !requested.includes(candidate)) };
};

const OPTION_PIXELS = /(\d{3,5})\s*[x×]\s*(\d{3,5})/;

const isOver2kSizeLabel = (label: string | undefined) => {
  const match = label ? OPTION_PIXELS.exec(label) : null;
  return match ? Number(match[1]) * Number(match[2]) > IDEOGRAM_46_MAX_2K_AREA : false;
};

const matchOutputSizeToSource = async (host: CanvasAgentHost, { matchSizeOf, settings = [] }: PromptBarSetup) => {
  const snapshot = host.getSnapshot();
  const source = snapshot.items.find(item => item.id === matchSizeOf);
  if (!source) return [];
  const size = { width: source.naturalWidth, height: source.naturalHeight };
  const hasVeryLowQuality = snapshot.settings.some(control => (
    control.options.find(option => option.value === control.value)?.label.toLowerCase() === 'very low'
  ));
  const changes = getEditSizeChanges(snapshot.settings, size).filter(({ control, value }) => {
    if (settings.some(change => change.control === control)) return false;
    if (!hasVeryLowQuality) return true;
    const optionLabel = snapshot.settings.find(candidate => candidate.id === control)
      ?.options.find(option => option.value === value)?.label;
    return !isOver2kSizeLabel(optionLabel);
  });
  return (await applySettingChanges(host, changes)).applied;
};

const MAX_SETTLE_RENDERS = 6;

const waitUntilSettled = async (host: CanvasAgentHost) => {
  const read = () => runFingerprint(host.getSnapshot(), host.getRunInputsSignature());
  let before = read();
  for (let render = 0; render < MAX_SETTLE_RENDERS; render += 1) {
    await host.waitForRender();
    const after = read();
    if (after === before) return;
    before = after;
  }
};

export const setUpPromptBar = async (host: CanvasAgentHost, setup: PromptBarSetup) => {
  assertKnownIds(host, [...setup.selectIds, ...(setup.lastFrameId ? [setup.lastFrameId] : [])]);
  assertFal(host);
  await applyModelAndMode(host, { mode: setup.mode, modelId: setup.modelId });
  const inputMode = await applyInputMode(host, setup);
  const imageMode = await applyImageToolMode(host, { ...setup, settings: inputMode.remaining });
  await waitUntilSettled(host);
  host.select(setup.selectIds);
  await host.waitForRender();
  if (setup.lastFrameId) {
    host.setLastFrame(setup.lastFrameId);
    await host.waitForRender();
    if (host.getSnapshot().selection.tailFrameId !== setup.lastFrameId) {
      throw new AgentToolError('last_frame_unsupported', 'The active video model does not take a last frame. Pick a model that supports first and last frames.');
    }
  }
  if (setup.prompt !== undefined) host.setPrompt(setup.prompt);
  await host.waitForRender();
  const { applied, unsupported } = await applySettingChanges(host, imageMode.remaining);
  const sizeChanges = await matchOutputSizeToSource(host, setup);
  await waitUntilSettled(host);
  return {
    applied: [...inputMode.applied, ...imageMode.applied, ...applied, ...sizeChanges],
    unsupported: [...inputMode.unsupported, ...imageMode.unsupported, ...unsupported],
  };
};

export const preparePromptBarRun = (host: CanvasAgentHost, toolName: string, waitFor: WaitFor, outcome: SettingOutcome, options: { includePrompt?: boolean } = {}): PreparedPaidRun => {
  const snapshot = assertReady(host, outcome.unsupported.length ? { unsupported: outcome.unsupported } : {});
  return {
    summary: buildApprovalSummary(host, snapshot, toolName, options),
    fingerprint: () => runFingerprint(host.getSnapshot(), host.getRunInputsSignature()),
    waitFor,
    start: observer => host.runGeneration(observer),
    extras: {
      ...settingExtras(outcome),
      ...(snapshot.generation.happyWanAction ? { happyWanAction: snapshot.generation.happyWanAction } : {}),
    },
  };
};

export const startAndWait = (prepared: Pick<PreparedPaidRun, 'start' | 'waitFor'>, waitMs: number, signal?: AbortSignal) => new Promise<GenerationRunResult>(resolve => {
  let jobId: string | undefined;
  let settled = false;
  const placed: GenerationPlacedPayload[] = [];
  const mediaIds = () => placed.flatMap(payload => payload.mediaIds);
  const finish = (result: GenerationRunResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    resolve(result);
  };
  const pending = () => finish({ status: 'running', mediaIds: mediaIds(), jobId });
  const onAbort = pending;
  const timer = setTimeout(pending, waitMs);
  signal?.addEventListener('abort', onAbort, { once: true });
  prepared.start({
    onJobQueued: id => {
      jobId ??= id;
      if (prepared.waitFor === 'queued') finish({ status: 'submitted', jobId: id });
    },
    onPlaced: payload => { placed.push(payload); },
    onError: message => finish({ status: 'failed', message: renderUiMessage(message, englishMessage), mediaIds: mediaIds(), jobId }),
  }).then(
    () => {
      const first = placed[0];
      if (first) finish({ status: 'placed', mediaIds: mediaIds(), mediaType: first.mediaType, modelLabel: first.modelLabel, modelId: first.modelId, jobId });
      else finish(jobId ? { status: 'failed', message: 'The generation finished without a result.', mediaIds: [], jobId } : { status: 'not_started' });
    },
    error => finish({
      status: 'failed', message: error instanceof Error ? error.message : String(error), mediaIds: mediaIds(), jobId,
      ...(error instanceof AgentToolError ? { refusal: error } : {}),
    }),
  );
});

const toOutcome = (result: GenerationRunResult, prepared: PreparedPaidRun, host: CanvasAgentHost): AgentToolOutcome => {
  const extras = prepared.extras ?? {};
  const modelLabel = prepared.summary.modelLabel ?? '';
  switch (result.status) {
    case 'placed': {
      const card: ResultCard = { kind: 'media', mediaIds: result.mediaIds, mediaType: result.mediaType, modelLabel: host.describeModel(result.modelId, result.modelLabel) ?? modelLabel };
      return { result: { status: 'placed', mediaIds: result.mediaIds, jobId: result.jobId, ...extras }, card };
    }
    case 'submitted':
      return {
        result: { status: 'submitted', jobId: result.jobId, message: 'Submitted. Call wait_for_jobs to wait for it, or tell the user it is running.', ...extras },
        card: { kind: 'job', jobId: result.jobId, modelLabel },
      };
    case 'running':
      return {
        result: { status: 'running', jobId: result.jobId, mediaIds: result.mediaIds, message: 'Still running. Call wait_for_jobs or list_jobs later.', ...extras },
        ...(result.jobId ? { card: { kind: 'job', jobId: result.jobId, modelLabel } as ResultCard } : {}),
      };
    case 'failed':
      if (result.refusal) throw result.refusal;
      throw new AgentToolError('generation_failed', result.message, { jobId: result.jobId });
    default:
      throw new AgentToolError('not_started', 'The app did not start this generation. A confirmation in the app may have been declined, or the app found nothing to run, for example because the item is gone or the result is already on the canvas.');
  }
};

export const DECLINED_RESULT = { denied: true, message: 'The user declined this request. Do not retry unless they ask again.' };

export const approvePaid = async (
  summary: ApprovalSummary,
  fingerprint: () => string,
  { signal, requestApproval }: Pick<AgentToolContext, 'signal' | 'requestApproval'>,
  changedMessage = 'The prompt bar or selection changed while waiting for approval. Prepare the request again.',
): Promise<AgentToolOutcome | null> => {
  const before = fingerprint();
  const decision = await requestApproval(summary);
  if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
  if (decision !== 'approved') {
    return {
      result: DECLINED_RESULT,
      denied: true,
    };
  }
  if (fingerprint() !== before) {
    throw new AgentToolError('inputs_changed', changedMessage);
  }
  return null;
};

export const runPaidTool = async (prepare: () => Promise<PreparedPaidRun>, { host, signal, requestApproval }: AgentToolContext): Promise<AgentToolOutcome> => {
  const prepared = await prepare();
  const declined = await approvePaid(prepared.summary, prepared.fingerprint, { signal, requestApproval }, prepared.changedMessage);
  if (declined) return declined;
  const waitMs = prepared.waitFor === 'queued' ? QUEUE_WAIT_MS : PLACEMENT_WAIT_MS;
  return toOutcome(await startAndWait(prepared, waitMs, signal), prepared, host);
};
