export type WorkspaceMode = 'canvas' | 'split' | 'nodes';
export type WorkspacePane = 'canvas' | 'nodes';
export type MapState = 'open' | 'off';

export type WorkspaceLayout = {
  effectiveMode: WorkspaceMode;
  splitAvailable: boolean;
  insetLeft: number;
  insetRight: number;
  footerScope: 'workspace' | 'canvasPane' | 'hidden';
};

export type WorkspaceLayoutInput = {
  width: number;
  chatOpen: boolean;
  notesOpen: boolean;
  chatWidth: number;
  notesWidth: number;
  preferredMode: WorkspaceMode;
  activePane: WorkspacePane;
  presentation: boolean;
};

export const MIN_PANE_WIDTH = 420;
export const MIN_SPLIT_WIDTH = MIN_PANE_WIDTH * 2;
export const DEFAULT_SPLIT_RATIO = 0.5;
const MIN_SPLIT_RATIO = 0.3;
const MAX_SPLIT_RATIO = 0.7;

const FOOTER_SCOPES: Record<WorkspaceMode, WorkspaceLayout['footerScope']> = {
  canvas: 'workspace',
  split: 'canvasPane',
  nodes: 'hidden',
};

const resolveEffectiveMode = (
  { preferredMode, activePane, presentation }: WorkspaceLayoutInput,
  splitAvailable: boolean,
): WorkspaceMode => {
  if (presentation) return 'canvas';
  return preferredMode === 'split' && !splitAvailable ? activePane : preferredMode;
};

export const resolveWorkspaceLayout = (input: WorkspaceLayoutInput): WorkspaceLayout => {
  const insetLeft = input.chatOpen ? input.chatWidth : 0;
  const insetRight = input.notesOpen ? input.notesWidth : 0;
  const available = input.width - insetLeft - insetRight;
  const splitAvailable = available >= MIN_SPLIT_WIDTH;
  const effectiveMode = resolveEffectiveMode(input, splitAvailable);
  const insetsFit = effectiveMode !== 'canvas' && available >= MIN_PANE_WIDTH;
  return {
    effectiveMode,
    splitAvailable,
    insetLeft: insetsFit ? insetLeft : 0,
    insetRight: insetsFit ? insetRight : 0,
    footerScope: FOOTER_SCOPES[effectiveMode],
  };
};

export const getSplitRatioRange = (availableWidth: number): { min: number; max: number } => {
  const smallestShare = availableWidth > 0 ? Math.min(DEFAULT_SPLIT_RATIO, MIN_PANE_WIDTH / availableWidth) : DEFAULT_SPLIT_RATIO;
  return { min: Math.max(MIN_SPLIT_RATIO, smallestShare), max: Math.min(MAX_SPLIT_RATIO, 1 - smallestShare) };
};

export const clampSplitRatio = (ratio: number, availableWidth: number): number => {
  const { min, max } = getSplitRatioRange(availableWidth);
  return Math.min(max, Math.max(min, ratio));
};
