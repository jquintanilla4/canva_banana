import { describe, expect, it } from 'vitest';
import { getModelUiCapabilities, type ModelUiCapabilityContext } from '../../services/modelCapabilities';
import { HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID } from '../../services/happyWanConfig';
import {
  FLUX_3_VIDEO_MODEL_ID,
  KLING_V4_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
} from '../../services/modelConfig';
import { getVideoFrameRoles } from '../videoFrameRoles';

function roles(modelId: string, context: ModelUiCapabilityContext = {}, hasFrameConflictingReferences = false) {
  return getVideoFrameRoles({ enabled: true, model: getModelUiCapabilities(modelId, context), context, hasFrameConflictingReferences });
}

describe('video frame destinations', () => {
  it('shows only the frame inputs the active variant can submit', () => {
    expect(roles(MINIMAX_H3_VIDEO_MODEL_ID, { miniMaxH3Variant: 'reference' })).toEqual(['reference']);
    expect(roles(MINIMAX_H3_VIDEO_MODEL_ID, { miniMaxH3Variant: 'standard' })).toEqual(['start', 'end']);
    expect(roles(VEO_31_IMAGE_TO_VIDEO_MODEL_ID, { veo31Variant: 'extend' })).toEqual([]);
    expect(roles(WAN_VISION_ENHANCER_MODEL_ID)).toEqual([]);
  });

  it('offers both frames and reference when Kling v4 can choose its input mode', () => {
    expect(roles(KLING_V4_VIDEO_MODEL_ID, { klingV4Variant: 'generate' })).toEqual(['start', 'end', 'reference']);
    expect(roles(KLING_V4_VIDEO_MODEL_ID, { klingV4Variant: 'generate' }, true)).toEqual(['reference']);
    expect(roles(KLING_V4_VIDEO_MODEL_ID, { klingV4Variant: 'edit' })).toEqual(['reference']);
  });

  it('offers start and end rather than references for Flux 3 First & Last Frame', () => {
    expect(roles(FLUX_3_VIDEO_MODEL_ID, { flux3Variant: 'first-last-frame' })).toEqual(['start', 'end']);
  });

  it.each([HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID])('respects the HappyWan route for %s', modelId => {
    expect(roles(modelId, { happyWanAction: 'extend' })).toEqual([]);
    expect(roles(modelId, { happyWanAction: 'edit' })).toEqual(['reference']);
    expect(roles(modelId, { happyWanAction: 'generate' }, true)).toEqual(['reference']);
  });
});
