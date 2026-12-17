import { isRecord } from '../../utils/isRecord';
import { clampNodeZoom, type NodeViewMemory } from './nodeViewport';

export type SavedNodePlace = { x: number; y: number; zoom: number; width: number; height: number; fitsAll?: true };

export type NodeViewPlace = {
  remember: (memory: NodeViewMemory) => void;
  take: () => NodeViewMemory | null;
  setLive: (read: (() => NodeViewMemory | null) | null) => void;
  save: () => SavedNodePlace | undefined;
  restore: (value: unknown) => void;
};

const SAVED_FOCUS_TOKEN = -1;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const toMemory = (value: unknown, documentVersion: number): NodeViewMemory | null => {
  if (!isRecord(value)) return null;
  const { x, y, zoom, width, height, fitsAll } = value;
  if (!isNumber(x) || !isNumber(y) || !isNumber(zoom) || !isNumber(width) || !isNumber(height) || zoom <= 0 || width <= 0 || height <= 0) return null;
  return {
    viewport: { x, y, zoom: clampNodeZoom(zoom) }, pane: { width, height }, documentVersion,
    focusToken: SAVED_FOCUS_TOKEN, fittedIds: fitsAll === true ? null : undefined, isFromFile: true,
  };
};

const toSavedPlace = ({ viewport: { x, y, zoom }, pane: { width, height }, fittedIds }: NodeViewMemory): SavedNodePlace | undefined => (
  width > 0 && height > 0 ? { x, y, zoom, width, height, ...(fittedIds === null ? { fitsAll: true } : {}) } : undefined
);

export const createNodeViewPlace = (getDocumentVersion: () => number): NodeViewPlace => {
  let memory: NodeViewMemory | null = null;
  let readLive: (() => NodeViewMemory | null) | null = null;
  const isCurrent = (candidate: NodeViewMemory | null): candidate is NodeViewMemory => candidate?.documentVersion === getDocumentVersion();
  return {
    remember: next => { if (isCurrent(next)) memory = next; },
    take: () => {
      const taken = isCurrent(memory) ? memory : null;
      memory = null;
      return taken;
    },
    setLive: read => { readLive = read; },
    save: () => {
      const shown = [readLive?.() ?? null, memory].find(isCurrent);
      return shown && toSavedPlace(shown);
    },
    restore: value => { memory = toMemory(value, getDocumentVersion()); },
  };
};
