import type {
  CanvasImage,
  CanvasRect,
  CanvasVideoPromptArea,
  CanvasVideoPromptBar,
  VideoModelCapabilityProfile,
  VideoPromptAreaMediaRole,
} from '../types';
import { isHappyWanVideoModel } from '../services/happyWanConfig';
import { DEFAULT_VIDEO_PROMPT_AREA_BORDER_COLOR } from './canvasColorOptions';
import { getEmbeddedBarFalOptions } from './embeddedVideoRouting';
import type { NewVideoPromptBarDefaults } from './videoPromptBarDefaults';
import {
  buildVideoPromptAreaLabel,
  clampAreaRect,
  getAreaPromptBarRect,
  getVideoPromptAreaCapabilityProfile,
  getVideoPromptAreaDropRole,
  syncVideoPromptAreaMembership,
} from './videoPromptAreas';

export type VideoAreaState = {
  areas: CanvasVideoPromptArea[];
  bars: CanvasVideoPromptBar[];
};

export const getVideoPromptAreaProfiles = (
  areas: readonly CanvasVideoPromptArea[],
  bars: readonly CanvasVideoPromptBar[],
): Record<string, VideoModelCapabilityProfile> => {
  const barByArea = new Map(bars.filter(bar => bar.assignedAreaId).map(bar => [bar.assignedAreaId as string, bar]));
  return Object.fromEntries(areas.map(area => {
    const bar = barByArea.get(area.id);
    return [area.id, getVideoPromptAreaCapabilityProfile(bar?.modelId, bar?.seedance2Variant, bar ? getEmbeddedBarFalOptions(bar) : undefined)];
  }));
};

export const syncVideoPromptAreas = (
  areas: CanvasVideoPromptArea[],
  bars: readonly CanvasVideoPromptBar[],
  images: CanvasImage[],
): CanvasVideoPromptArea[] => syncVideoPromptAreaMembership(areas, images, { profileByAreaId: getVideoPromptAreaProfiles(areas, bars) });

export const createVideoPromptBarForArea = (
  area: CanvasVideoPromptArea,
  defaults: NewVideoPromptBarDefaults,
  id: string = crypto.randomUUID(),
): CanvasVideoPromptBar => ({
  id,
  assignedAreaId: area.id,
  ...defaults,
  ...getAreaPromptBarRect(area),
});

export const resetHappyWanActionOnPromptChange = (before: CanvasVideoPromptBar, after: CanvasVideoPromptBar): CanvasVideoPromptBar => {
  const happyWan = after.falOptions?.happyWan;
  if (isHappyWanVideoModel(after.modelId) && after.prompt !== before.prompt && happyWan && happyWan.action !== 'generate') {
    return { ...after, falOptions: { ...after.falOptions, happyWan: { ...happyWan, action: 'generate' } } };
  }
  return after;
};

export const addVideoPromptArea = (
  state: VideoAreaState,
  rect: CanvasRect,
  images: CanvasImage[],
  barDefaults: NewVideoPromptBarDefaults | null,
  ids: { areaId: string; barId: string } = { areaId: crypto.randomUUID(), barId: crypto.randomUUID() },
): VideoAreaState & { area: CanvasVideoPromptArea; bar: CanvasVideoPromptBar | null } => {
  const sequence = state.areas.reduce((highest, area) => Math.max(highest, area.sequence), 0) + 1;
  const base: CanvasVideoPromptArea = {
    id: ids.areaId,
    sequence,
    label: buildVideoPromptAreaLabel(sequence),
    borderColor: DEFAULT_VIDEO_PROMPT_AREA_BORDER_COLOR,
    promptBarId: null,
    orderedMediaIds: [],
    ...clampAreaRect(rect),
  };
  const bar = barDefaults ? createVideoPromptBarForArea(base, barDefaults, ids.barId) : null;
  const area = bar ? { ...base, promptBarId: bar.id } : base;
  const bars = bar ? [...state.bars, bar] : state.bars;
  const areas = syncVideoPromptAreas([...state.areas, area], bars, images);
  return { areas, bars, area: areas[areas.length - 1], bar };
};

export const updateVideoPromptArea = (
  state: VideoAreaState,
  areaId: string,
  change: { rect?: CanvasRect; borderColor?: string },
  images: CanvasImage[],
): VideoAreaState => {
  const moved = state.areas.map(area => (area.id === areaId
    ? { ...area, ...(change.rect ? clampAreaRect(change.rect) : {}), ...(change.borderColor ? { borderColor: change.borderColor } : {}) }
    : area));
  const areas = change.rect ? syncVideoPromptAreas(moved, state.bars, images) : moved;
  const bars = state.bars.map(bar => {
    const owner = areas.find(area => area.id === bar.assignedAreaId);
    return owner ? { ...bar, ...getAreaPromptBarRect(owner) } : bar;
  });
  return { areas, bars };
};

export const addVideoPromptBar = (
  state: VideoAreaState,
  areaId: string,
  defaults: NewVideoPromptBarDefaults,
  images: CanvasImage[],
  barId: string = crypto.randomUUID(),
) => {
  const area = state.areas.find(candidate => candidate.id === areaId);
  if (!area) throw new Error(`Unknown video prompt area ${areaId}`);
  const bar = createVideoPromptBarForArea(area, defaults, barId);
  const bars = [...state.bars, bar];
  const areas = syncVideoPromptAreas(state.areas.map(candidate => (candidate.id === areaId ? { ...candidate, promptBarId: bar.id } : candidate)), bars, images);
  return { areas, bars, bar };
};

export const removeVideoPromptBar = (state: VideoAreaState, barId: string): VideoAreaState => ({
  areas: state.areas.map(area => (area.promptBarId === barId ? { ...area, promptBarId: null } : area)),
  bars: state.bars.filter(bar => bar.id !== barId),
});

export const replaceVideoPromptBar = (state: VideoAreaState, bar: CanvasVideoPromptBar, images: CanvasImage[]): VideoAreaState => {
  const bars = state.bars.map(candidate => (candidate.id === bar.id ? bar : candidate));
  return { areas: syncVideoPromptAreas(state.areas, bars, images), bars };
};

export const getAllowedVideoPromptAreaRoles = (media: CanvasImage, profile: VideoModelCapabilityProfile): VideoPromptAreaMediaRole[] => {
  const modifierSets = [{}, { shiftKey: true }, { altKey: true }];
  return [...new Set(modifierSets.map(modifiers => getVideoPromptAreaDropRole(media, profile, modifiers)).filter((role): role is VideoPromptAreaMediaRole => role !== null))];
};

export const setVideoPromptAreaRoles = (
  state: VideoAreaState,
  areaId: string,
  roles: ReadonlyMap<string, VideoPromptAreaMediaRole>,
  images: CanvasImage[],
): VideoAreaState => ({
  bars: state.bars,
  areas: syncVideoPromptAreas(state.areas.map(area => (area.id === areaId
    ? { ...area, mediaRoles: { ...(area.mediaRoles ?? {}), ...Object.fromEntries(roles) } }
    : area)), state.bars, images),
});
