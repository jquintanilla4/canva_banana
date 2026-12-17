import { useCallback, useLayoutEffect, useRef } from 'react';
import type { UiMessage } from '../localization/uiMessage';
import { discardToolResult, runMediaTool, ToolRunError } from '../services/mediaToolOperations';
import type { ToolRun } from '../services/nodeGraph/recipe';
import { findReplaceableResult, placeToolResult, type PlacedToolResult, type ToolResultPlace } from '../services/nodeGraph/toolResults';
import type { CanvasImage } from '../types';
import { stopCanvasMediaPlaybackByIds } from '../utils/canvasMediaPlayback';
import type { AppState } from './useCanvasHistory';
import type { CanvasDocument } from './useNodeGraphEdits';

export type MediaToolRequest = { nodeId: string; version: number; runId: string; signature: string; toolRun: ToolRun };
export type MediaToolOutcome = { status: 'placed'; itemIds: string[]; place: ToolResultPlace } | { status: 'failed'; message: UiMessage } | { status: 'cancelled' };
export type RunTool = (request: MediaToolRequest, signal: AbortSignal) => Promise<MediaToolOutcome>;

type MediaToolRunsArgs = {
  getCanvasDocument: () => CanvasDocument;
  setState: (updater: (state: AppState) => AppState) => void;
  showMessage: (message: UiMessage) => void;
};

const COMMIT_WAIT_MS = 5_000;
const RENDER_INTERVAL_MS = 16;

const nextRender = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, RENDER_INTERVAL_MS); });

const hasSource = (images: readonly CanvasImage[], { id, file }: CanvasImage): boolean => images.some(image => image.id === id && image.file === file);

const makeResult = async ({ toolRun }: MediaToolRequest, source: CanvasImage, signal: AbortSignal): Promise<CanvasImage | Exclude<MediaToolOutcome, { status: 'placed' }>> => {
  try {
    return await runMediaTool(toolRun.settings, source, signal);
  } catch (error) {
    if (signal.aborted) return { status: 'cancelled' };
    return { status: 'failed', message: error instanceof ToolRunError ? error.uiMessage : { key: 'nodes.tool.failed' } };
  }
};

export function useMediaToolRuns(args: MediaToolRunsArgs): RunTool {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });

  return useCallback<RunTool>(async (request, signal) => {
    const { nodeId, version, runId, signature, toolRun: { sourceId } } = request;
    const read = () => latest.current.getCanvasDocument();
    const source = read().state.images.find(({ id }) => id === sourceId);
    if (!source || read().version !== version) return { status: 'cancelled' };
    const result = await makeResult(request, source, signal);
    if ('status' in result) return result;

    const drop = (): MediaToolOutcome => {
      discardToolResult(result);
      return { status: 'cancelled' };
    };
    const current = read();
    if (signal.aborted || current.version !== version || !hasSource(current.state.images, source)) return drop();

    const replaced = findReplaceableResult(current.state, nodeId);
    if (replaced) stopCanvasMediaPlaybackByIds(current.state.images, [replaced.id]);
    const at = Date.now();
    const placement: { placed?: PlacedToolResult | null } = {};
    latest.current.setState(state => {
      placement.placed = hasSource(state.images, source) ? placeToolResult(state, { nodeId, sourceId, result, runId, signature, at }) : null;
      return placement.placed?.state ?? state;
    });

    const revision = result.metadata?.revision;
    const giveUpAt = performance.now() + COMMIT_WAIT_MS;
    do {
      await nextRender();
      const { version: shownVersion, state } = read();
      if (shownVersion !== version || placement.placed === null) return drop();
      if (placement.placed && state.images.some(({ metadata }) => metadata?.revision === revision)) {
        const { itemId, outcome, previousId } = placement.placed;
        if (outcome === 'kept_edited') latest.current.showMessage({ key: 'nodes.tool.keptEdited' });
        return { status: 'placed', itemIds: [itemId], place: { outcome, ...(previousId === undefined ? {} : { previousId }) } };
      }
    } while (performance.now() < giveUpAt);
    return { status: 'failed', message: { key: 'nodes.run.notPlaced' } };
  }, []);
}
