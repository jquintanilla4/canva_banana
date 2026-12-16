import type { CanvasImage } from '../../types';
import { getVideoDraft, type SeedanceDraft } from '../seedanceDraft/draft';
import { hasVolcengineLastFrame } from '../volcengineMedia';

type UnfinishedWork = { draft?: SeedanceDraft; lastFrameTaskId?: string };

export const findUnfinishedWork = (item: CanvasImage, getImages: () => readonly CanvasImage[]): UnfinishedWork | null => {
  if (item.mediaType !== 'video') return null;
  const draft = getVideoDraft(item);
  const taskId = item.metadata?.volcengineLastFrameTaskId;
  const lastFrameTaskId = taskId && !hasVolcengineLastFrame(getImages(), taskId) ? taskId : undefined;
  return draft || lastFrameTaskId ? { draft, lastFrameTaskId } : null;
};
