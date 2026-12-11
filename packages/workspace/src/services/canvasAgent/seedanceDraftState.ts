import type { CanvasImage } from '../../types';
import { getVideoDraft, SEEDANCE_FINAL_RESOLUTIONS, type SeedanceFinalResolution } from '../seedanceDraft/draft';
import { getSeedanceDraftFinalizer } from '../seedanceDraft/finalizers';
import { getSavedDraftFinalization, hasSeedanceFinalVideo } from '../seedanceDraft/journal';

export type DraftFinalState = 'render' | 'resume' | 'restore' | 'on_canvas' | 'expired' | 'needs_user_recovery';

export const getDraftFinalState = (images: readonly CanvasImage[], item: CanvasImage, resolution: SeedanceFinalResolution, now = Date.now()): DraftFinalState | null => {
  const draft = getVideoDraft(item);
  if (!draft) return null;
  if (hasSeedanceFinalVideo(images, draft.requestId, resolution)) return 'on_canvas';
  const task = getSavedDraftFinalization(draft, resolution);
  if (task?.kind === 'submitting') return 'needs_user_recovery';
  if (task?.kind === 'completed') return 'restore';
  if (task?.kind === 'submitted') return 'resume';
  return now >= draft.expiresAt ? 'expired' : 'render';
};

export const describeDraft = (images: readonly CanvasImage[], item: CanvasImage, now = Date.now()) => {
  const draft = getVideoDraft(item);
  if (!draft) return undefined;
  return {
    expires: `${new Date(draft.expiresAt).toISOString().slice(0, 19)}Z`,
    finals: Object.fromEntries(SEEDANCE_FINAL_RESOLUTIONS.map(resolution => [resolution, getDraftFinalState(images, item, resolution, now)])) as Record<SeedanceFinalResolution, DraftFinalState>,
  };
};

export const draftFinalModelLabel = (item: CanvasImage, resolution: SeedanceFinalResolution) => {
  const draft = getVideoDraft(item);
  return draft ? getSeedanceDraftFinalizer(draft.provider).finalModelLabel(resolution) : undefined;
};
