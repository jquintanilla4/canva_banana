import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CanvasImage,
  CanvasVideoPromptArea,
  CanvasVideoPromptBar,
  VideoPromptAreaMembership,
} from '../types';
import { FLUX_3_VIDEO_MODEL_ID } from '../services/modelConfig';
import { useLocale } from '../localization/LocaleProvider';
import { getHappyWanInputConflict, isHappyWanVideoModel, resolveEmbeddedHappyWanSettings } from '../services/happyWanConfig';
import { createVideoPromptBarForArea, getVideoPromptAreaProfiles, resetHappyWanActionOnPromptChange } from '../utils/videoPromptAreaEdits';
import { isKlingV4VideoModel } from '../services/klingV4Config';
import { buildPromptBarModelControls, getPromptBarModelOptions } from '../services/promptBarConfig';
import { buildEmbeddedPromptBarControlsInput } from '../services/promptBarSettingsView';
import type { VolcengineAssetMention } from '../services/volcengineSettings';
import {
  buildVideoPromptAreaMembership,
  getEmbeddedVideoPromptBarModelId,
  isUsableVideoPromptAreaModel,
} from '../utils/videoPromptAreas';
import { buildEmbeddedFlux3PromptState } from '../utils/embeddedFlux3';
import { getNewVideoPromptBarDefaults } from '../utils/videoPromptBarDefaults';
import type { UseFalSettingsResult } from './useFalSettings';
import type { AppState } from './useCanvasHistory';

type UseVideoPromptBarsArgs = {
  displayedImages: CanvasImage[];
  displayedVideoPromptAreas: CanvasVideoPromptArea[];
  displayedVideoPromptBars: CanvasVideoPromptBar[];
  setLiveVideoPromptAreas: (areas: CanvasVideoPromptArea[]) => void;
  setLiveVideoPromptBars: (bars: CanvasVideoPromptBar[]) => void;
  setState: (updater: (prevState: AppState) => AppState) => void;
  setError: (message: string | null) => void;
  fal: UseFalSettingsResult;
  tokenHubSeedanceEnabled?: boolean;
  isLoading: boolean;
};

// Everything the on-canvas video prompt areas/bars need from App: area selection,
// bar creation and edits, per-area capability profiles and media memberships, and
// the control builder for embedded prompt bars.
export function useVideoPromptBars({
  displayedImages,
  displayedVideoPromptAreas,
  displayedVideoPromptBars,
  setLiveVideoPromptAreas,
  setLiveVideoPromptBars,
  setState,
  setError,
  fal,
  tokenHubSeedanceEnabled,
  isLoading,
}: UseVideoPromptBarsArgs) {
  const { t } = useLocale();
  const [selectedVideoPromptAreaId, setSelectedVideoPromptAreaId] = useState<string | null>(null);

  const handleVideoPromptAreasChange = useCallback((nextAreas: CanvasVideoPromptArea[]) => {
    setLiveVideoPromptAreas(nextAreas);
  }, [setLiveVideoPromptAreas]);

  const handleVideoPromptBarsChange = useCallback((nextBars: CanvasVideoPromptBar[]) => {
    setLiveVideoPromptBars(nextBars);
  }, [setLiveVideoPromptBars]);

  const handleCreateVideoPromptBar = useCallback(() => {
    if (displayedVideoPromptAreas.length === 0) {
      return;
    }
    const selectedArea = selectedVideoPromptAreaId
      ? displayedVideoPromptAreas.find(area => area.id === selectedVideoPromptAreaId) ?? null
      : null;
    const targetArea = selectedArea && !selectedArea.promptBarId
      ? selectedArea
      : [...displayedVideoPromptAreas].reverse().find(area => !area.promptBarId) ?? null;
    if (!targetArea) {
      setError('Each video prompt area already has a prompt bar.');
      return;
    }
    const newBar = createVideoPromptBarForArea(targetArea, getNewVideoPromptBarDefaults(fal));
    setState(prevState => ({
      ...prevState,
      videoPromptAreas: prevState.videoPromptAreas.map(area => (
        area.id === targetArea.id ? { ...area, promptBarId: newBar.id } : area
      )),
      videoPromptBars: [...prevState.videoPromptBars, newBar],
    }));
  }, [displayedVideoPromptAreas, fal, selectedVideoPromptAreaId, setError, setState]);

  const handleEmbeddedPromptBarUpdate = useCallback((barId: string, updater: (bar: CanvasVideoPromptBar) => CanvasVideoPromptBar) => {
    setLiveVideoPromptBars(displayedVideoPromptBars.map(bar => {
      if (bar.id !== barId) return bar;
      return resetHappyWanActionOnPromptChange(bar, updater(bar));
    }));
  }, [displayedVideoPromptBars, setLiveVideoPromptBars]);

  useEffect(() => {
    if (!selectedVideoPromptAreaId) {
      return;
    }
    const hasSelectedArea = displayedVideoPromptAreas.some(area => area.id === selectedVideoPromptAreaId);
    if (!hasSelectedArea) {
      setSelectedVideoPromptAreaId(null);
    }
  }, [displayedVideoPromptAreas, selectedVideoPromptAreaId]);

  const videoPromptAreaProfiles = useMemo(() => (
    getVideoPromptAreaProfiles(displayedVideoPromptAreas, displayedVideoPromptBars)
  ), [displayedVideoPromptAreas, displayedVideoPromptBars]);
  const videoPromptAreaMemberships = useMemo(() => (
    displayedVideoPromptAreas.reduce<Record<string, VideoPromptAreaMembership>>((acc, area) => {
      acc[area.id] = buildVideoPromptAreaMembership(area, displayedImages, videoPromptAreaProfiles[area.id]);
      return acc;
    }, {})
  ), [displayedImages, displayedVideoPromptAreas, videoPromptAreaProfiles]);
  const videoPromptAreaMembershipList = useMemo(() => (
    Object.values(videoPromptAreaMemberships) as VideoPromptAreaMembership[]
  ), [videoPromptAreaMemberships]);
  const videoPromptAreaLabelMap = useMemo(() => (
    videoPromptAreaMembershipList.reduce<Record<string, string>>((acc, membership) => {
      Object.entries(membership.orderLabels).forEach(([mediaId, label]) => {
        acc[mediaId] = label;
      });
      return acc;
    }, {})
  ), [videoPromptAreaMembershipList]);
  const ignoredVideoPromptMediaIds = useMemo(() => (
    videoPromptAreaMembershipList.flatMap(membership => membership.ignoredMediaIds)
  ), [videoPromptAreaMembershipList]);
  const acceptedVideoPromptImageIds = useMemo(() => (
    videoPromptAreaMembershipList.flatMap(membership => [
      ...(membership.primaryImageId ? [membership.primaryImageId] : []),
      ...membership.acceptedImageIds,
      ...(membership.tailImageId ? [membership.tailImageId] : []),
    ])
  ), [videoPromptAreaMembershipList]);
  const acceptedVideoPromptVideoIds = useMemo(() => (
    videoPromptAreaMembershipList.flatMap(membership => membership.acceptedVideoIds)
  ), [videoPromptAreaMembershipList]);
  const acceptedVideoPromptAudioIds = useMemo(() => (
    videoPromptAreaMembershipList.flatMap(membership => membership.acceptedAudioIds)
  ), [videoPromptAreaMembershipList]);
  const acceptedVideoPromptElementIds = useMemo(() => (
    videoPromptAreaMembershipList.flatMap(membership => membership.elementImageIds)
  ), [videoPromptAreaMembershipList]);

  const embeddedVideoPromptBarModelOptions = useMemo(() => (
    getPromptBarModelOptions('video', tokenHubSeedanceEnabled)
      .filter(option => isUsableVideoPromptAreaModel(option.value))
      .map(option => ({ value: option.value, label: option.label }))
  ), [tokenHubSeedanceEnabled]);

  const getEmbeddedVideoPromptBarSubmitError = useCallback((
    bar: CanvasVideoPromptBar,
    membership: VideoPromptAreaMembership | undefined = bar.assignedAreaId ? videoPromptAreaMemberships[bar.assignedAreaId] : undefined,
  ): string | null => {
    if (isHappyWanVideoModel(bar.modelId)) {
      const { action } = resolveEmbeddedHappyWanSettings(bar, Boolean(membership?.sourceVideoId));
      const conflict = getHappyWanInputConflict(action, {
        hasSource: Boolean(membership?.sourceVideoId),
        hasEndFrame: Boolean(membership?.tailImageId),
        imageCount: membership?.acceptedImageIds.length ?? 0,
        videoCount: membership?.acceptedVideoIds.length ?? 0,
        audioCount: membership?.acceptedAudioIds.length ?? 0,
      });
      return conflict ? t(conflict) : null;
    }
    if (isKlingV4VideoModel(bar.modelId) && bar.falOptions?.klingV4Variant === 'edit' && !membership?.sourceVideoId) {
      return 'Select a source video for Kling v4 Edit.';
    }
    if (getEmbeddedVideoPromptBarModelId(bar.modelId) !== FLUX_3_VIDEO_MODEL_ID) {
      return null;
    }
    return buildEmbeddedFlux3PromptState(bar, membership).runPlan.error;
  }, [t, videoPromptAreaMemberships]);

  const buildEmbeddedVideoPromptBarControlsFor = useCallback((
    bar: CanvasVideoPromptBar,
    barMembership: VideoPromptAreaMembership | undefined,
    arkAssetMentions: readonly VolcengineAssetMention[],
    updateBar: (barId: string, updater: (bar: CanvasVideoPromptBar) => CanvasVideoPromptBar) => void,
  ) => (
    buildPromptBarModelControls(buildEmbeddedPromptBarControlsInput({ bar, barMembership, fal, updateBar, tokenHubSeedanceEnabled, isLoading }), arkAssetMentions) ?? []
  ), [fal, isLoading, tokenHubSeedanceEnabled]);

  const buildEmbeddedVideoPromptBarControls = useCallback((bar: CanvasVideoPromptBar, arkAssetMentions: readonly VolcengineAssetMention[]) => (
    buildEmbeddedVideoPromptBarControlsFor(
      bar,
      bar.assignedAreaId ? videoPromptAreaMemberships[bar.assignedAreaId] : undefined,
      arkAssetMentions,
      handleEmbeddedPromptBarUpdate,
    )
  ), [buildEmbeddedVideoPromptBarControlsFor, handleEmbeddedPromptBarUpdate, videoPromptAreaMemberships]);

  const handleVideoPromptAreaBorderColorChange = useCallback((areaId: string, color: string) => {
    setState(prevState => {
      const areaIndex = prevState.videoPromptAreas.findIndex(area => area.id === areaId);
      if (areaIndex === -1) {
        return prevState;
      }
      const nextAreas = [...prevState.videoPromptAreas];
      nextAreas[areaIndex] = { ...nextAreas[areaIndex], borderColor: color };
      return { ...prevState, videoPromptAreas: nextAreas };
    });
  }, [setState]);

  return {
    selectedVideoPromptAreaId,
    setSelectedVideoPromptAreaId,
    handleVideoPromptAreasChange,
    handleVideoPromptBarsChange,
    handleCreateVideoPromptBar,
    handleEmbeddedPromptBarUpdate,
    handleVideoPromptAreaBorderColorChange,
    videoPromptAreaProfiles,
    videoPromptAreaMemberships,
    videoPromptAreaLabelMap,
    ignoredVideoPromptMediaIds,
    acceptedVideoPromptImageIds,
    acceptedVideoPromptVideoIds,
    acceptedVideoPromptAudioIds,
    acceptedVideoPromptElementIds,
    embeddedVideoPromptBarModelOptions,
    getEmbeddedVideoPromptBarSubmitError,
    buildEmbeddedVideoPromptBarControls,
    buildEmbeddedVideoPromptBarControlsFor,
  };
}
