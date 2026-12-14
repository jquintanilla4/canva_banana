import { describe, expect, it } from 'vitest';
import { HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID } from '../../services/happyWanConfig';
import type { CanvasImage, CanvasVideoPromptArea } from '../../types';
import { FAL_SEEDANCE_2_VIDEO_MODEL_ID, SEEDANCE_2_VIDEO_MODEL_ID } from '../../services/modelConfig';
import {
  buildEmbeddedSeedanceAreaMembership,
  buildEmbeddedFlux3GenerationOverrides,
  buildVideoPromptAreaMembership,
  FULL_VIDEO_PROMPT_BAR_SCALE_THRESHOLD,
  getAreaPromptBarRect,
  getEmbeddedVideoPromptBarRenderWidth,
  getEmbeddedVideoPromptBarSizeMode,
  getMentionOptionsFromMembership,
  getVideoPromptAreaCapabilityProfile,
  getVideoPromptBarVisualScale,
  MINI_VIDEO_PROMPT_BAR_SIZE,
  syncVideoPromptAreaMembership,
} from '../videoPromptAreas';

const buildCanvasMedia = (id: string, mediaType: CanvasImage['mediaType']): CanvasImage => ({
  id,
  element: document.createElement(mediaType === 'video' ? 'video' : 'img'),
  mediaType,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  naturalWidth: 100,
  naturalHeight: 100,
  file: new File(['test'], `${id}.${mediaType === 'audio' ? 'mp3' : mediaType === 'video' ? 'mp4' : 'png'}`, {
    type: mediaType === 'audio' ? 'audio/mpeg' : mediaType === 'video' ? 'video/mp4' : 'image/png',
  }),
});

describe('video prompt area helpers', () => {
  it.each([HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID])('keeps a lone still as a start frame without a reference mention for %s', modelId => {
    const still = buildCanvasMedia('still', 'image');
    const membership = buildVideoPromptAreaMembership({
      id: 'area', sequence: 1, label: 'Area', x: 0, y: 0, width: 600, height: 400,
      orderedMediaIds: [still.id], promptBarId: null,
    }, [still], getVideoPromptAreaCapabilityProfile(modelId));
    expect(membership.primaryImageId).toBe(still.id);
    expect(getMentionOptionsFromMembership(membership)).toEqual([]);
  });

  it.each([HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID])('lets %s stage source clips and tagged video references', modelId => {
    const media = [
      buildCanvasMedia('still', 'image'), buildCanvasMedia('audio', 'audio'),
      buildCanvasMedia('video-a', 'video'), buildCanvasMedia('video-b', 'video'),
    ];
    const area: CanvasVideoPromptArea = {
      id: 'area', sequence: 1, label: 'Area', x: 0, y: 0, width: 600, height: 400,
      orderedMediaIds: media.map(item => item.id), promptBarId: null,
    };
    const profile = getVideoPromptAreaCapabilityProfile(modelId);
    expect(buildVideoPromptAreaMembership(area, media, profile)).toMatchObject({
      primaryImageId: undefined, sourceVideoId: 'video-a', acceptedImageIds: ['still'], acceptedVideoIds: ['video-b'],
      orderLabels: { still: '@Image1', audio: '@Audio1', 'video-a': '@Video1', 'video-b': '@Video2' },
    });
    expect(buildVideoPromptAreaMembership({
      ...area, mediaRoles: { 'video-a': 'reference', 'video-b': 'reference' },
    }, media, profile)).toMatchObject({
      primaryImageId: undefined, sourceVideoId: undefined, acceptedImageIds: ['still'], acceptedVideoIds: ['video-a', 'video-b'],
      orderLabels: { still: '@Image1', audio: '@Audio1', 'video-a': '@Video1', 'video-b': '@Video2' },
    });
  });

  it('uses Kling v4 reference roles and switches Edit to one source video with native mentions', () => {
    const media = [
      buildCanvasMedia('image-b', 'image'),
      buildCanvasMedia('video-b', 'video'),
      buildCanvasMedia('image-a', 'image'),
      buildCanvasMedia('video-a', 'video'),
      buildCanvasMedia('audio-a', 'audio'),
    ];
    const area: CanvasVideoPromptArea = {
      id: 'kling-area', sequence: 1, label: 'Kling area', x: 0, y: 0, width: 600, height: 400,
      orderedMediaIds: media.map(item => item.id), promptBarId: null,
    };
    const generate = getVideoPromptAreaCapabilityProfile('kling/v4');
    const generatedMembership = buildVideoPromptAreaMembership(area, media, generate);
    expect(generate.supportsTextOnly).toBe(true);
    expect(generatedMembership.acceptedImageIds).toEqual(['image-b', 'image-a']);
    expect(generatedMembership.acceptedVideoIds).toEqual(['video-b', 'video-a']);
    expect(generatedMembership.ignoredMediaIds).toEqual(['audio-a']);
    expect(generatedMembership.orderLabels).toEqual({
      'image-b': '@Image1', 'image-a': '@Image2', 'video-b': '@Video1', 'video-a': '@Video2',
    });

    const edit = getVideoPromptAreaCapabilityProfile('kling/v4', undefined, { klingV4Variant: 'edit' });
    const editMembership = buildVideoPromptAreaMembership(area, media, edit);
    expect(edit.supportsTextOnly).toBe(false);
    expect(editMembership.sourceVideoId).toBe('video-b');
    expect(editMembership.acceptedVideoIds).toEqual([]);
    expect(editMembership.ignoredMediaIds).toEqual(['video-a', 'audio-a']);
    expect(editMembership.orderLabels).toEqual({ 'image-b': '@Image1', 'image-a': '@Image2', 'video-b': '@Video1' });
  });

  it('marks overflow media as ignored while preserving accepted order labels', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 400,
      height: 240,
      orderedMediaIds: ['image-1', 'video-1', 'audio-1', 'video-2', 'video-3', 'video-4'],
      promptBarId: null,
    };
    const images = [
      buildCanvasMedia('image-1', 'image'),
      buildCanvasMedia('video-1', 'video'),
      buildCanvasMedia('audio-1', 'audio'),
      buildCanvasMedia('video-2', 'video'),
      buildCanvasMedia('video-3', 'video'),
      buildCanvasMedia('video-4', 'video'),
    ];

    const membership = buildVideoPromptAreaMembership(area, images);

    expect(membership.acceptedImageIds).toEqual(['image-1']);
    expect(membership.acceptedVideoIds).toEqual(['video-1', 'video-2', 'video-3']);
    expect(membership.acceptedAudioIds).toEqual(['audio-1']);
    expect(membership.ignoredMediaIds).toEqual(['video-4']);
    expect(membership.orderLabels).toEqual({
      'image-1': '@Image1',
      'video-1': '@Video1',
      'video-2': '@Video2',
      'video-3': '@Video3',
      'audio-1': '@Audio1',
    });
  });

  it('limits Smart embedded memberships to the first two still images', () => {
    const filteredMembership = buildEmbeddedSeedanceAreaMembership({
      orderedMediaIds: ['image-1', 'video-1', 'image-2', 'audio-1', 'image-3'],
      acceptedImageIds: ['image-1', 'image-2', 'image-3'],
      acceptedVideoIds: ['video-1'],
      acceptedAudioIds: ['audio-1'],
      elementImageIds: [],
      ignoredMediaIds: [],
      orderLabels: {
        'image-1': '@Image1',
        'video-1': '@Video1',
        'image-2': '@Image2',
        'audio-1': '@Audio1',
        'image-3': '@Image3',
      },
    }, 'smart');

    expect(filteredMembership.acceptedImageIds).toEqual(['image-1', 'image-2']);
    expect(filteredMembership.acceptedVideoIds).toEqual([]);
    expect(filteredMembership.acceptedAudioIds).toEqual([]);
    expect(filteredMembership.ignoredMediaIds).toEqual(['video-1', 'audio-1', 'image-3']);
    expect(filteredMembership.orderLabels).toEqual({
      'image-1': '@Image1',
      'image-2': '@Image2',
    });
  });

  it('gives MiniMax H3 Standard still-frame roles and Reference multimodal roles', () => {
    const standard = getVideoPromptAreaCapabilityProfile('minimax/h3', undefined, {
      miniMaxH3Variant: 'standard',
    });
    const reference = getVideoPromptAreaCapabilityProfile('minimax/h3', undefined, {
      miniMaxH3Variant: 'reference',
    });

    expect(standard.supportsTextOnly).toBe(true);
    expect(standard.defaultImageRole).toBe('primary');
    expect(standard.shiftImageRole).toBe('tail');
    expect(standard.supportedMediaTypes).toEqual(['image']);
    expect(reference.defaultImageRole).toBe('reference');
    expect(reference.supportedMediaTypes).toEqual(['image', 'video', 'audio']);
    expect(reference.maxImages).toBe(9);
    expect(reference.maxVideos).toBe(3);
    expect(reference.maxAudios).toBe(3);
  });

  it('gives embedded Seedance 2.5 Smart and Reference their separate capabilities', () => {
    const smart = getVideoPromptAreaCapabilityProfile('bytedance/seedance-2.5', undefined, {
      seedance25Variant: 'smart',
    });
    const reference = getVideoPromptAreaCapabilityProfile('bytedance/seedance-2.5', undefined, {
      seedance25Variant: 'reference',
    });

    expect(smart.supportsTextOnly).toBe(true);
    expect(smart.defaultImageRole).toBe('primary');
    expect(smart.shiftImageRole).toBe('tail');
    expect(smart.supportedMediaTypes).toEqual(['image']);
    expect(reference.defaultImageRole).toBe('reference');
    expect(reference.supportedMediaTypes).toEqual(['image', 'video', 'audio']);
    expect(reference.maxImages).toBe(30);
    expect(reference.maxVideos).toBe(10);
    expect(reference.maxAudios).toBe(10);
  });

  it('gives every Flux 3 variant its canvas media roles and limits', () => {
    const smart = getVideoPromptAreaCapabilityProfile('blackforestlabs/flux-3', undefined, { flux3Variant: 'smart' });
    const firstLast = getVideoPromptAreaCapabilityProfile('blackforestlabs/flux-3', undefined, { flux3Variant: 'first-last-frame' });
    const keyframes = getVideoPromptAreaCapabilityProfile('blackforestlabs/flux-3', undefined, { flux3Variant: 'keyframes' });
    const extend = getVideoPromptAreaCapabilityProfile('blackforestlabs/flux-3', undefined, { flux3Variant: 'extend' });

    expect(smart).toEqual(expect.objectContaining({ supportedMediaTypes: ['image'], maxImages: 1, supportsTextOnly: true }));
    expect(firstLast).toEqual(expect.objectContaining({ defaultImageRole: 'reference', maxImages: 2, supportsTextOnly: false }));
    expect(keyframes).toEqual(expect.objectContaining({ defaultImageRole: 'reference', maxImages: 10, supportsTextOnly: false }));
    expect(extend).toEqual(expect.objectContaining({ supportedMediaTypes: ['video'], maxImages: 0, maxVideos: 1 }));
  });

  it('maps ordered embedded Flux media into variant-specific generation roles', () => {
    const membership = {
      orderedMediaIds: ['image-1', 'image-2', 'video-1'],
      acceptedImageIds: ['image-1', 'image-2'],
      acceptedVideoIds: ['video-1'],
      acceptedAudioIds: [],
      elementImageIds: [],
      ignoredMediaIds: [],
      orderLabels: { 'image-1': '@Image1', 'image-2': '@Image2', 'video-1': '@Video1' },
    };

    expect(buildEmbeddedFlux3GenerationOverrides(membership, 'first-last-frame')).toEqual({
      primaryImageId: 'image-1',
      videoLastFrameImageId: 'image-2',
      referenceImageIds: [],
      sourceVideoId: undefined,
    });
    expect(buildEmbeddedFlux3GenerationOverrides(membership, 'keyframes').referenceImageIds).toEqual(['image-1', 'image-2']);
    expect(buildEmbeddedFlux3GenerationOverrides(membership, 'extend').sourceVideoId).toBe('video-1');
  });

  it('gives Volcengine Seedance 2 Edit multimodal slots and Extend video-only slots', () => {
    const edit = getVideoPromptAreaCapabilityProfile(SEEDANCE_2_VIDEO_MODEL_ID, 'edit');
    const extend = getVideoPromptAreaCapabilityProfile(SEEDANCE_2_VIDEO_MODEL_ID, 'extend');

    expect(edit.supportedMediaTypes).toEqual(['image', 'video', 'audio']);
    expect(edit.maxImages).toBe(9);
    expect(edit.maxVideos).toBe(3);
    expect(edit.maxAudios).toBe(3);
    expect(extend.supportedMediaTypes).toEqual(['video']);
    expect(extend.maxVideos).toBe(3);
    expect(extend.maxImages).toBe(0);
    expect(extend.maxAudios).toBe(0);
  });

  it('supports video and image references for Volcengine Seedance 2.5 Extend', () => {
    const extend25 = getVideoPromptAreaCapabilityProfile(SEEDANCE_2_VIDEO_MODEL_ID, 'extend', { seedance2VolcengineModel: 'seedance25' });

    expect(extend25.supportedMediaTypes).toEqual(['image', 'video']);
    expect(extend25.defaultImageRole).toBe('reference');
    expect(extend25.maxImages).toBe(30);
    expect(extend25.maxVideos).toBe(10); // 2.5 chains up to 10 clips.
  });

  it.each(['reference', 'edit'] as const)('uses the full Volcengine Seedance 2.5 reference envelope for %s areas', variant => {
    const profile = getVideoPromptAreaCapabilityProfile(SEEDANCE_2_VIDEO_MODEL_ID, variant, { seedance2VolcengineModel: 'seedance25' });

    expect(profile.supportedMediaTypes).toEqual(['image', 'video', 'audio']);
    expect(profile.maxImages).toBe(30);
    expect(profile.maxVideos).toBe(10);
    expect(profile.maxAudios).toBe(10);
  });

  it('falls back to the Reference profile when a Fal bar carries a stale Extend variant', () => {
    const profile = getVideoPromptAreaCapabilityProfile(FAL_SEEDANCE_2_VIDEO_MODEL_ID, 'extend');

    expect(profile.supportedMediaTypes).toEqual(['image', 'video', 'audio']); // Fal has no Extend mode; Reference slots apply.
  });

  it('ignores image and audio drops in Seedance 2 Extend areas', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 400,
      height: 240,
      orderedMediaIds: ['video-1', 'image-1', 'audio-1'],
      promptBarId: null,
    };
    const images = [
      buildCanvasMedia('video-1', 'video'),
      buildCanvasMedia('image-1', 'image'),
      buildCanvasMedia('audio-1', 'audio'),
    ];
    const profile = getVideoPromptAreaCapabilityProfile(SEEDANCE_2_VIDEO_MODEL_ID, 'extend');

    const membership = buildVideoPromptAreaMembership(area, images, profile);

    expect(membership.acceptedVideoIds).toEqual(['video-1']);
    expect(membership.acceptedImageIds).toEqual([]);
    expect(membership.acceptedAudioIds).toEqual([]);
    expect(membership.ignoredMediaIds).toEqual(['image-1', 'audio-1']);
  });

  it('re-appends media when it leaves an area and enters again', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: ['image-1', 'image-2'],
      promptBarId: null,
    };
    const image1 = buildCanvasMedia('image-1', 'image');
    const image2 = buildCanvasMedia('image-2', 'image');
    image1.x = 400; // Move image-1 out of the area.

    const afterLeave = syncVideoPromptAreaMembership([area], [image1, image2]);
    expect(afterLeave[0].orderedMediaIds).toEqual(['image-2']);

    image1.x = 10; // Move image-1 back into the area.
    const afterReturn = syncVideoPromptAreaMembership(afterLeave, [image1, image2]);
    expect(afterReturn[0].orderedMediaIds).toEqual(['image-2', 'image-1']);
  });

  it('assigns Grok embedded image drops as primary inputs', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: [],
      promptBarId: null,
    };
    const image = buildCanvasMedia('image-1', 'image');

    const [syncedArea] = syncVideoPromptAreaMembership([area], [image], {
      profileByAreaId: { 'area-1': getVideoPromptAreaCapabilityProfile('xai/grok-imagine-video/image-to-video') },
    });
    const membership = buildVideoPromptAreaMembership(syncedArea, [image], getVideoPromptAreaCapabilityProfile('xai/grok-imagine-video/image-to-video'));

    expect(syncedArea.mediaRoles).toEqual({ 'image-1': 'primary' });
    expect(membership.primaryImageId).toBe('image-1');
  });

  it('normalizes stale reference image roles after switching to image-to-video models', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: ['image-1'],
      mediaRoles: { 'image-1': 'reference' },
      promptBarId: null,
    };
    const image = buildCanvasMedia('image-1', 'image');
    const profile = getVideoPromptAreaCapabilityProfile('xai/grok-imagine-video/image-to-video');

    const [syncedArea] = syncVideoPromptAreaMembership([area], [image], {
      profileByAreaId: { 'area-1': profile },
    });
    const membership = buildVideoPromptAreaMembership(syncedArea, [image], profile);

    expect(syncedArea.mediaRoles).toEqual({ 'image-1': 'primary' });
    expect(membership.primaryImageId).toBe('image-1');
    expect(membership.acceptedImageIds).toEqual([]);
  });

  it('assigns Kling O3 option drops as elements and shift drops as references', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: [],
      promptBarId: null,
    };
    const elementImage = buildCanvasMedia('element-1', 'image');
    const referenceImage = buildCanvasMedia('reference-1', 'image');
    referenceImage.x = 120;
    const profile = getVideoPromptAreaCapabilityProfile('fal-ai/kling-video/o3/pro/reference-to-video');

    const [afterElement] = syncVideoPromptAreaMembership([area], [elementImage], {
      profileByAreaId: { 'area-1': profile },
      modifiers: { altKey: true },
    });
    const [afterReference] = syncVideoPromptAreaMembership([afterElement], [elementImage, referenceImage], {
      profileByAreaId: { 'area-1': profile },
      modifiers: { shiftKey: true },
    });
    const membership = buildVideoPromptAreaMembership(afterReference, [elementImage, referenceImage], profile);

    expect(afterReference.mediaRoles).toEqual({ 'element-1': 'element', 'reference-1': 'reference' });
    expect(membership.elementImageIds).toEqual(['element-1']);
    expect(membership.acceptedImageIds).toEqual(['reference-1']);
  });

  it('limits Kling O3 references without counting the primary image', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: ['primary-1', 'reference-1', 'reference-2', 'reference-3', 'reference-4', 'reference-5'],
      mediaRoles: {
        'primary-1': 'primary',
        'reference-1': 'reference',
        'reference-2': 'reference',
        'reference-3': 'reference',
        'reference-4': 'reference',
        'reference-5': 'reference',
      },
      promptBarId: null,
    };
    const images = area.orderedMediaIds.map(id => buildCanvasMedia(id, 'image'));
    const profile = getVideoPromptAreaCapabilityProfile('fal-ai/kling-video/o3/pro/reference-to-video');

    const membership = buildVideoPromptAreaMembership(area, images, profile);

    expect(membership.primaryImageId).toBe('primary-1');
    expect(membership.acceptedImageIds).toEqual(['reference-1', 'reference-2', 'reference-3', 'reference-4']);
    expect(membership.ignoredMediaIds).toEqual(['reference-5']);
  });

  it('assigns Wan 2.7 Reference videos as reference videos', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: [],
      promptBarId: null,
    };
    const video = buildCanvasMedia('video-1', 'video');
    const profile = getVideoPromptAreaCapabilityProfile('fal-ai/wan/v2.7', undefined, { wan27VideoVariant: 'reference' });

    const [syncedArea] = syncVideoPromptAreaMembership([area], [video], {
      profileByAreaId: { 'area-1': profile },
    });
    const membership = buildVideoPromptAreaMembership(syncedArea, [video], profile);

    expect(syncedArea.mediaRoles).toEqual({ 'video-1': 'reference' });
    expect(membership.acceptedVideoIds).toEqual(['video-1']);
  });

  it('assigns Veo 3.1 Extend videos as source videos', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: [],
      promptBarId: null,
    };
    const video = buildCanvasMedia('video-1', 'video');
    const profile = getVideoPromptAreaCapabilityProfile('fal-ai/veo3.1/image-to-video', undefined, { veo31Variant: 'extend' });

    const [syncedArea] = syncVideoPromptAreaMembership([area], [video], {
      profileByAreaId: { 'area-1': profile },
    });
    const membership = buildVideoPromptAreaMembership(syncedArea, [video], profile);

    expect(syncedArea.mediaRoles).toEqual({ 'video-1': 'sourceVideo' });
    expect(membership.sourceVideoId).toBe('video-1');
    expect(membership.ignoredMediaIds).toEqual([]);
  });

  it.each(['fal-ai/sync-lipsync/v3', 'fal-ai/infinitalk/video-to-video'])('keeps video and audio source roles for %s', modelId => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      orderedMediaIds: [],
      promptBarId: null,
    };
    const video = buildCanvasMedia('video-1', 'video');
    const audio = buildCanvasMedia('audio-1', 'audio');
    audio.x = 120;
    const profile = getVideoPromptAreaCapabilityProfile(modelId);

    const [syncedArea] = syncVideoPromptAreaMembership([area], [video, audio], {
      profileByAreaId: { 'area-1': profile },
    });
    const membership = buildVideoPromptAreaMembership(syncedArea, [video, audio], profile);

    expect(syncedArea.mediaRoles).toEqual({ 'video-1': 'sourceVideo', 'audio-1': 'sourceAudio' });
    expect(membership.sourceVideoId).toBe('video-1');
    expect(membership.sourceAudioId).toBe('audio-1');
  });

  it('keeps video prompt bars readable when the canvas is zoomed far out', () => {
    expect(getVideoPromptBarVisualScale(0.12, 920, 1600)).toBe(0.8);
  });

  it('keeps the readability floor even when the area fit would be smaller', () => {
    expect(getVideoPromptBarVisualScale(0.12, 920, 360)).toBe(0.8);
  });

  it('still respects the owning area fit once it clears the readability floor', () => {
    expect(getVideoPromptBarVisualScale(1, 920, 900)).toBeCloseTo((900 - 48) / 920, 5);
  });

  it('snaps assigned bars to full scale once the canvas reaches the 50 percent threshold', () => {
    expect(getVideoPromptBarVisualScale(FULL_VIDEO_PROMPT_BAR_SCALE_THRESHOLD, 920, 1600)).toBe(1);
  });

  it('eases assigned bars toward full scale just below the 50 percent threshold', () => {
    expect(getVideoPromptBarVisualScale(FULL_VIDEO_PROMPT_BAR_SCALE_THRESHOLD - 0.01, 920, 1600)).toBeCloseTo(0.99, 5);
  });

  it('smoothly scales assigned bars through the reduced full-shell range', () => {
    expect(getVideoPromptBarVisualScale(0.42, 920, 1600)).toBeCloseTo(0.92, 5);
  });

  it('keeps assigned bars full above the 30 percent zoom threshold', () => {
    expect(getEmbeddedVideoPromptBarSizeMode(0.7, 500)).toBe('full');
  });

  it('keeps assigned bars full exactly at the 30 percent zoom threshold', () => {
    expect(getEmbeddedVideoPromptBarSizeMode(0.3, 1200)).toBe('full');
  });

  it('switches assigned bars into mini mode once the canvas is below the 30 percent zoom threshold', () => {
    expect(getEmbeddedVideoPromptBarSizeMode(0.29, 1200)).toBe('mini');
  });

  it('keeps mini bar widths tied to the visible area before scaling', () => {
    expect(getEmbeddedVideoPromptBarRenderWidth('mini', 240)).toBeCloseTo((240 - 24) / 0.8, 5);
    expect(getEmbeddedVideoPromptBarRenderWidth('mini', 1400)).toBe(MINI_VIDEO_PROMPT_BAR_SIZE.width);
  });

  it('snaps embedded prompt bars to the bottom center of the area', () => {
    const area: CanvasVideoPromptArea = {
      id: 'area-1',
      sequence: 1,
      label: 'Video prompt area 01',
      x: 100,
      y: 50,
      width: 1200,
      height: 800,
      orderedMediaIds: [],
      promptBarId: 'bar-1',
    };

    expect(getAreaPromptBarRect(area)).toEqual({
      x: 240,
      y: 676,
      width: 920,
      height: 190,
    });
  });
});
