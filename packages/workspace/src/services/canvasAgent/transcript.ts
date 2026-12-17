import type {
  AgentToolStatus,
  ApprovalDetail,
  ApprovalStatus,
  ApprovalSummary,
  BatchApprovalSummary,
  ChatTextMessage,
  ChatTranscriptEntry,
  ResultCard,
  ToolEntry,
} from './transcriptTypes';
import { CANVAS_EDIT_ACTIONS } from './transcriptTypes';

export const TRANSCRIPT_LIMITS = Object.freeze({
  entries: 200,
  textChars: 12_000,
  argsChars: 4_000,
  resultChars: 4_000,
  idChars: 120,
  nameChars: 80,
  mediaIds: 16,
  details: 12,
  detailChars: 200,
  legacyMessages: 40,
  replayToolChars: 600,
});

const TOOL_STATUSES = new Set<AgentToolStatus>(['running', 'done', 'error', 'denied', 'interrupted']);
const APPROVAL_STATUSES = new Set<ApprovalStatus>(['pending', 'approved', 'denied', 'expired']);

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord => value !== null && typeof value === 'object' && !Array.isArray(value);
const clamp = (value: unknown, max: number): string | null => typeof value === 'string' ? value.slice(0, max) : null;
const id = (value: unknown): string | null => {
  const text = clamp(value, TRANSCRIPT_LIMITS.idChars);
  return text ? text : null;
};
const ids = (value: unknown, max: number): string[] => Array.isArray(value)
  ? value.flatMap(item => {
    const itemId = id(item);
    return itemId ? [itemId] : [];
  }).slice(0, max)
  : [];
const mode = (value: unknown): 'image' | 'video' | null => value === 'image' || value === 'video' ? value : null;
const count = (value: unknown): number | null => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

const normalizeCard = (value: unknown): ResultCard | undefined => {
  if (!isRecord(value)) return undefined;
  switch (value.kind) {
    case 'media': {
      const mediaType = value.mediaType === 'audio' ? 'audio' : mode(value.mediaType);
      const modelLabel = clamp(value.modelLabel, TRANSCRIPT_LIMITS.nameChars);
      const replacedCount = count(value.replacedCount);
      return mediaType && modelLabel !== null
        ? { kind: 'media', mediaIds: ids(value.mediaIds, TRANSCRIPT_LIMITS.mediaIds), mediaType, modelLabel, ...(replacedCount ? { replacedCount } : {}) }
        : undefined;
    }
    case 'canvasEdit': {
      const action = CANVAS_EDIT_ACTIONS.find(known => known === value.action) ?? null;
      const itemCount = count(value.itemCount);
      const editId = id(value.editId);
      return action && itemCount !== null ? { kind: 'canvasEdit', action, itemCount, ...(editId ? { editId } : {}) } : undefined;
    }
    case 'job': {
      const jobId = id(value.jobId);
      const modelLabel = clamp(value.modelLabel, TRANSCRIPT_LIMITS.nameChars);
      return jobId && modelLabel !== null ? { kind: 'job', jobId, modelLabel } : undefined;
    }
    case 'batch': {
      const batchId = id(value.batchId);
      const total = count(value.total);
      return batchId && total !== null ? { kind: 'batch', batchId, total } : undefined;
    }
    case 'batchRow': {
      const batchId = id(value.batchId);
      const rowId = id(value.rowId);
      const sourceRow = count(value.sourceRow);
      return batchId && rowId && sourceRow !== null ? { kind: 'batchRow', batchId, rowId, sourceRow } : undefined;
    }
    case 'promptDraft': {
      const draftMode = mode(value.mode);
      const text = clamp(value.text, TRANSCRIPT_LIMITS.textChars);
      const previous = clamp(value.previous, TRANSCRIPT_LIMITS.textChars);
      return draftMode && text ? { kind: 'promptDraft', mode: draftMode, text, ...(previous ? { previous } : {}) } : undefined;
    }
    default:
      return undefined;
  }
};

const normalizeDetails = (value: unknown): ApprovalDetail[] => Array.isArray(value)
  ? value.flatMap(detail => {
    if (!isRecord(detail)) return [];
    const key = clamp(detail.key, TRANSCRIPT_LIMITS.nameChars);
    const detailValue = clamp(detail.value, TRANSCRIPT_LIMITS.detailChars);
    return key && detailValue !== null ? [{ key, value: detailValue }] : [];
  }).slice(0, TRANSCRIPT_LIMITS.details)
  : [];

const normalizeDraftRender = (value: unknown): ApprovalSummary['draftRender'] | null => {
  if (!isRecord(value)) return null;
  const resolution = value.resolution === '1080p' || value.resolution === '4k' ? value.resolution : null;
  const action = value.action === 'render' || value.action === 'resume' || value.action === 'restore' ? value.action : null;
  return resolution && action ? { resolution, action } : null;
};

const normalizeReplaceCanvas = (value: unknown): ApprovalSummary['replaceCanvas'] | null => {
  if (!isRecord(value) || (value.source !== 'backup' && value.source !== 'file' && value.source !== 'empty')) return null;
  const fileName = clamp(value.fileName, TRANSCRIPT_LIMITS.nameChars);
  const savedAt = count(value.savedAt);
  return {
    source: value.source, ...(fileName ? { fileName } : {}), ...(savedAt !== null ? { savedAt } : {}),
    ...(value.safetyCopy === true ? { safetyCopy: true as const } : {}),
    ...(value.originalCopy === true ? { originalCopy: true as const } : {}),
    ...(value.nodesRunning === true ? { nodesRunning: true as const } : {}),
  };
};

const normalizeSummary = (value: unknown): ApprovalSummary | null => {
  if (!isRecord(value)) return null;
  const tool = clamp(value.tool, TRANSCRIPT_LIMITS.nameChars);
  const toolClass = value.toolClass === 'paid' || value.toolClass === 'destructive' ? value.toolClass : null;
  if (!tool || !toolClass) return null;
  const summary: ApprovalSummary = {
    tool,
    toolClass,
    inputIds: ids(value.inputIds, TRANSCRIPT_LIMITS.mediaIds),
    details: normalizeDetails(value.details),
  };
  const modelLabel = clamp(value.modelLabel, TRANSCRIPT_LIMITS.nameChars);
  if (modelLabel) summary.modelLabel = modelLabel;
  const summaryMode = mode(value.mode);
  if (summaryMode) summary.mode = summaryMode;
  const prompt = clamp(value.prompt, TRANSCRIPT_LIMITS.textChars);
  if (prompt) summary.prompt = prompt;
  const outputCount = count(value.outputCount);
  if (outputCount !== null) summary.outputCount = outputCount;
  const batch = normalizeBatchSummary(value.batch);
  if (batch) summary.batch = batch;
  if (value.warning === 'may_be_charged_twice') summary.warning = value.warning;
  const draftRender = normalizeDraftRender(value.draftRender);
  if (draftRender) summary.draftRender = draftRender;
  const replaceCanvas = normalizeReplaceCanvas(value.replaceCanvas);
  if (replaceCanvas) summary.replaceCanvas = replaceCanvas;
  return summary;
};

const normalizeBatchSummary = (value: unknown): BatchApprovalSummary | null => {
  if (!isRecord(value)) return null;
  const fileName = clamp(value.fileName, TRANSCRIPT_LIMITS.nameChars);
  const column = clamp(value.column, TRANSCRIPT_LIMITS.nameChars);
  const rows = count(value.rows);
  if (fileName === null || column === null || rows === null) return null;
  const aspectRatio = clamp(value.aspectRatio, TRANSCRIPT_LIMITS.nameChars);
  const resolution = clamp(value.resolution, TRANSCRIPT_LIMITS.nameChars);
  return {
    fileName, column, rows,
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(resolution ? { resolution } : {}),
  };
};

const normalizeEntry = (value: unknown): ChatTranscriptEntry | null => {
  if (!isRecord(value)) return null;
  const entryId = id(value.id);
  if (!entryId) return null;
  switch (value.kind) {
    case 'user':
    case 'assistant': {
      const text = clamp(value.text, TRANSCRIPT_LIMITS.textChars);
      if (text === null) return null;
      if (value.kind === 'user') return { kind: 'user', id: entryId, text };
      const turnId = id(value.turnId);
      return turnId ? { kind: 'assistant', id: entryId, text, turnId } : { kind: 'assistant', id: entryId, text };
    }
    case 'tool': {
      const turnId = id(value.turnId);
      const name = clamp(value.name, TRANSCRIPT_LIMITS.nameChars);
      const args = clamp(value.args, TRANSCRIPT_LIMITS.argsChars);
      const status = TOOL_STATUSES.has(value.status as AgentToolStatus) ? value.status as AgentToolStatus : null;
      if (!turnId || !name || args === null || !status) return null;
      const entry: ToolEntry = { kind: 'tool', id: entryId, turnId, name, args, status: status === 'running' ? 'interrupted' : status };
      const result = clamp(value.result, TRANSCRIPT_LIMITS.resultChars);
      if (result !== null) entry.result = result;
      const card = normalizeCard(value.card);
      if (card) entry.card = card;
      return entry;
    }
    case 'approval': {
      const toolCallId = id(value.toolCallId);
      const requestId = id(value.requestId);
      const status = APPROVAL_STATUSES.has(value.status as ApprovalStatus) ? value.status as ApprovalStatus : null;
      const summary = normalizeSummary(value.summary);
      if (!toolCallId || !requestId || !status || !summary) return null;
      return {
        kind: 'approval', id: entryId, toolCallId, requestId, status: status === 'pending' ? 'expired' : status, summary,
        ...(value.auto === true ? { auto: true as const } : {}),
      };
    }
    case 'notice': {
      const text = clamp(value.text, TRANSCRIPT_LIMITS.textChars);
      const tone = value.tone === 'error' || value.tone === 'info' ? value.tone : null;
      return text !== null && tone ? { kind: 'notice', id: entryId, tone, text } : null;
    }
    default:
      return null;
  }
};

export const normalizeTranscriptEntries = (value: unknown): ChatTranscriptEntry[] | null => {
  if (!Array.isArray(value)) return null;
  return value
    .slice(-TRANSCRIPT_LIMITS.entries)
    .map(normalizeEntry)
    .filter((entry): entry is ChatTranscriptEntry => entry !== null);
};

export const capTranscriptEntries = (entries: readonly ChatTranscriptEntry[]): ChatTranscriptEntry[] => {
  const capped = entries.slice(-TRANSCRIPT_LIMITS.entries);
  const firstUser = capped.findIndex(entry => entry.kind === 'user');
  return firstUser <= 0 ? capped : capped.slice(firstUser);
};

export const entriesFromLegacyMessages = (messages: readonly ChatTextMessage[], createId: () => string): ChatTranscriptEntry[] =>
  messages.map(message => ({ kind: message.role, id: createId(), text: message.content }));

export const entriesToLegacyMessages = (entries: readonly ChatTranscriptEntry[]): ChatTextMessage[] => {
  const messages = entries.flatMap((entry): ChatTextMessage[] => {
    if (entry.kind === 'user') return [{ role: 'user', content: entry.text }];
    if (entry.kind === 'assistant' && entry.text.trim()) return [{ role: 'assistant', content: entry.text }];
    return [];
  }).slice(-TRANSCRIPT_LIMITS.legacyMessages);
  const firstUser = messages.findIndex(message => message.role === 'user');
  return firstUser === -1 ? [] : messages.slice(firstUser);
};

const describeToolStep = (entry: ToolEntry): string => {
  const outcome = entry.status === 'done' ? entry.result ?? '' : entry.status;
  return `[${entry.name} ${entry.args}] -> ${outcome}`.slice(0, TRANSCRIPT_LIMITS.replayToolChars);
};

export const entriesToReplayTurns = (entries: readonly ChatTranscriptEntry[]): ChatTextMessage[] => {
  const turns: ChatTextMessage[] = [];
  let assistantLines: string[] = [];
  const flushAssistant = () => {
    const text = assistantLines.join('\n').trim();
    if (text) turns.push({ role: 'assistant', content: text });
    assistantLines = [];
  };
  for (const entry of entries) {
    if (entry.kind === 'user') {
      flushAssistant();
      turns.push({ role: 'user', content: entry.text });
    } else if (entry.kind === 'assistant') {
      assistantLines.push(entry.text);
    } else if (entry.kind === 'tool') {
      assistantLines.push(describeToolStep(entry));
    }
  }
  flushAssistant();
  const firstUser = turns.findIndex(turn => turn.role === 'user');
  return firstUser === -1 ? [] : turns.slice(firstUser);
};
