import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { readFluxBatchImage, type FluxBatchResultRow } from '../services/fluxBatchService';
import { loadImageFromBlob } from '../services/mediaService';
import { getWorkspaceSignal } from '../services/workspaceSession';
import type { CanvasImage } from '../types';
import { placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import type { AppState } from './useCanvasHistory';

export const useFluxBatchCanvasPlacement = (
  getCanvasDocument: () => { version: number },
  setState: Dispatch<SetStateAction<AppState>>,
) => useCallback(async (batchId: string, row: FluxBatchResultRow) => {
  const { version } = getCanvasDocument();
  const signal = getWorkspaceSignal();
  const file = await readFluxBatchImage(batchId, row);
  const element = await loadImageFromBlob(file);
  signal?.throwIfAborted();
  if (getCanvasDocument().version !== version) return false;
  const { naturalWidth, naturalHeight } = element;
  const image: CanvasImage = {
    id: crypto.randomUUID(),
    element,
    mediaType: 'image',
    x: 0,
    y: 0,
    width: naturalWidth,
    height: naturalHeight,
    naturalWidth,
    naturalHeight,
    rotation: 0,
    file,
    metadata: { source: 'generated', prompt: row.input.prompt, modelLabel: 'FLUX 3.1' },
  };
  setState(prev => getCanvasDocument().version === version
    ? { ...prev, images: [...prev.images, ...placeImagesAfterCanvasTail(prev.images, [image])] }
    : prev);
  return true;
}, [getCanvasDocument, setState]);
