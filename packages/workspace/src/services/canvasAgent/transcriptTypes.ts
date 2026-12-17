export type AgentToolClass = 'read' | 'free' | 'paid' | 'destructive';

export type AgentToolStatus = 'running' | 'done' | 'error' | 'denied' | 'interrupted';

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';

export type ApprovalDetail = { key: string; value: string };

export type ApprovalStep = { name: string; modelLabel?: string; details: string[]; prompt?: string; inputIds: string[]; fromSteps: number[]; free?: true };
export type ApprovalBlock = { name: string; reason: string };

export type ApprovalSummary = {
  tool: string;
  toolClass: 'paid' | 'destructive';
  modelLabel?: string;
  mode?: 'image' | 'video';
  prompt?: string;
  inputIds: string[];
  outputCount?: number;
  details: ApprovalDetail[];
  batch?: BatchApprovalSummary;
  warning?: 'may_be_charged_twice';
  alwaysAsk?: true;
  draftRender?: { resolution: '1080p' | '4k'; action: 'render' | 'resume' | 'restore' };
  replaceCanvas?: ReplaceCanvasSummary;
  steps?: ApprovalStep[];
  blocked?: ApprovalBlock[];
  bypassed?: string[];
};

export type ReplaceCanvasSummary = { source: 'backup' | 'file' | 'empty'; fileName?: string; savedAt?: number; safetyCopy?: true; originalCopy?: true; nodesRunning?: true };

export type BatchApprovalSummary = {
  fileName: string;
  column: string;
  rows: number;
  aspectRatio?: string;
  resolution?: string;
};

export const CANVAS_EDIT_ACTIONS = ['arrange', 'delete', 'tidy', 'transform', 'reorder', 'duplicate', 'crop', 'resize', 'favorite', 'captureFrame', 'notes', 'clearStrokes', 'drawStrokes', 'boundingBoxes', 'videoArea', 'videoBar', 'removeBackground', 'svgLayers', 'nodes'] as const;

export type CanvasEditAction = typeof CANVAS_EDIT_ACTIONS[number];

export type ResultCard =
  | { kind: 'media'; mediaIds: string[]; mediaType: 'image' | 'video' | 'audio'; modelLabel: string; replacedCount?: number }
  | { kind: 'canvasEdit'; action: CanvasEditAction; itemCount: number; editId?: string }
  | { kind: 'job'; jobId: string; modelLabel: string }
  | { kind: 'batch'; batchId: string; total: number }
  | { kind: 'batchRow'; batchId: string; rowId: string; sourceRow: number }
  | { kind: 'promptDraft'; mode: 'image' | 'video'; text: string; previous?: string };

export type UserEntry = { kind: 'user'; id: string; text: string };
export type AssistantEntry = { kind: 'assistant'; id: string; text: string; turnId?: string };
export type ToolEntry = {
  kind: 'tool';
  id: string;
  turnId: string;
  name: string;
  args: string;
  status: AgentToolStatus;
  result?: string;
  card?: ResultCard;
  retrying?: true;
};
export type ApprovalEntry = {
  kind: 'approval';
  id: string;
  toolCallId: string;
  requestId: string;
  status: ApprovalStatus;
  summary: ApprovalSummary;
  auto?: true;
};
export type NoticeEntry = { kind: 'notice'; id: string; tone: 'error' | 'info'; text: string };

export type ChatTranscriptEntry = UserEntry | AssistantEntry | ToolEntry | ApprovalEntry | NoticeEntry;

export type ChatTextMessage = { role: 'user' | 'assistant'; content: string };
