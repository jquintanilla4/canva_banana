import type { ModelUiCapabilities, ModelUiCapabilityContext } from '../services/modelCapabilities';
import { isFalVideoModelId, WAN_VISION_ENHANCER_MODEL_ID } from '../services/modelConfig';
import { getVideoModelInputProfile } from '../services/videoModelInputProfiles';

export type VideoFrameRole = 'start' | 'end' | 'reference';
export type VideoFrameAction = VideoFrameRole | 'canvas' | 'download';

export function getVideoFrameRoles({
  enabled, model, context, hasFrameConflictingReferences,
}: {
  enabled: boolean;
  model: ModelUiCapabilities;
  context: ModelUiCapabilityContext;
  hasFrameConflictingReferences: boolean;
}): VideoFrameRole[] {
  if (!enabled || !isFalVideoModelId(model.id) || model.id === WAN_VISION_ENHANCER_MODEL_ID) return [];

  const profile = getVideoModelInputProfile(model.id, context.seedance2Variant, context);
  if (profile.maxImages === 0 || !profile.supportedMediaTypes.includes('image')) return [];
  const { klingV4GenerateMode, museVideo2GenerateMode, happyWanAction, flux3FflfMode } = model.selection;
  if (happyWanAction === 'extend') return [];
  if (happyWanAction === 'edit') return ['reference'];
  if (flux3FflfMode) return ['start', 'end'];

  const imageRoles = [profile.defaultImageRole, profile.shiftImageRole, profile.altImageRole];
  const roles: VideoFrameRole[] = [];
  if (!hasFrameConflictingReferences) {
    if (imageRoles.includes('primary') || klingV4GenerateMode || museVideo2GenerateMode) roles.push('start');
    if (model.supportsTailFrame) roles.push('end');
  }
  if (imageRoles.includes('reference')) roles.push('reference');
  return roles;
}
