import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { vi } from 'vitest';
import { formatMessage, type Translate } from '../../../localization/index.mjs';
import type { CanvasEditApi } from '../components/Canvas';
import { BackToNodeChip } from '../components/app/BackToNodeChip';
import { NodeView } from '../components/nodes/NodeView';
import { WorkspaceSplit } from '../components/app/WorkspaceSplit';
import type { CanvasItemActions } from '../hooks/useCanvasItemActions';
import { useCanvasHistory } from '../hooks/useCanvasHistory';
import type { PlaceUploads } from '../hooks/useCanvasMediaActions';
import type { GenerationRunObserver, HandleGenerateOptions } from '../hooks/useGeneration';
import { useItemTranscription } from '../hooks/useItemTranscription';
import { useStemSeparation } from '../hooks/useStemSeparation';
import { useNodeEditSession, type ItemEditors, type NodeEditSession } from '../hooks/useNodeEditSession';
import { useNodeModels } from '../hooks/useNodeModels';
import { useNodeWorkspace, type NodeWorkspace } from '../hooks/useNodeWorkspace';
import { useWorkspaceView } from '../hooks/useWorkspaceView';
import type { BlindTestMapping } from '../services/blindTestService';
import type { TranscribeOptions } from '../services/fal/transcribe';
import type { SeparateStemsFalOptions, SeparateStemsFalResult } from '../services/fal/stemSeparation';
import { createNodeEditors } from '../services/nodeGraph/nodeEditors';
import { createNodeRunStore } from '../services/nodeGraph/runStore';
import { createNodeViewPlace, type NodeViewPlace } from '../services/nodeGraph/nodeViewPlace';
import { GPT_IMAGE_26_MODEL_ID } from '../services/gptImage26Config';
import { KLING_V4_VIDEO_MODEL_ID } from '../services/klingV4Config';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage, CanvasNote, CanvasTranscript, FalQueueJob, GenerationInputs, Path, Point } from '../types';
import { createValueStore } from '../utils/valueStore';
import { createItemActions } from './canvasItemActions';

export const translate: Translate = (key, values) => formatMessage('en', key, values);

type MapModelOptions = Parameters<typeof useNodeModels>[0]['mapModelOptions'];

export type HarnessOptions = {
  projectName?: string | null;
  images?: CanvasImage[];
  nodeGraph?: NodeGraphState;
  selectedImageIds?: string[];
  blindTestMapping?: BlindTestMapping;
  mapModelOptions?: MapModelOptions;
  falJobs?: FalQueueJob[];
  presentation?: boolean;
  locked?: boolean;
  chatOpen?: boolean;
  notesOpen?: boolean;
  itemActions?: Partial<CanvasItemActions>;
  notes?: CanvasNote[];
  paths?: Path[];
  soundItemIds?: ReadonlySet<string> | null;
  editors?: Partial<ItemEditors>;
  isSuspended?: boolean;
  showsDetails?: boolean;
  hasGoogle?: boolean;
};

const keepModelNames: MapModelOptions = options => options;
const NOTHING_SELECTED: string[] = [];
const NO_JOBS: FalQueueJob[] = [];
const NO_SCRATCH = { current: null };

export const createHarnessHandlers = () => ({
  transcribe: vi.fn<(file: File, options: TranscribeOptions) => Promise<CanvasTranscript>>(async () => { throw new Error('No transcript was prepared.'); }),
  separateStems: vi.fn<(file: File, options: SeparateStemsFalOptions) => Promise<SeparateStemsFalResult>>(async () => { throw new Error('No stem separation result was prepared.'); }),
  handleGenerate: vi.fn<(inputs: GenerationInputs, options: HandleGenerateOptions) => Promise<void>>(async () => undefined),
  retryFalJob: vi.fn<(jobId: string, observer?: GenerationRunObserver) => Promise<boolean>>(async () => true),
  downloadItems: vi.fn(),
  resizeItems: vi.fn(),
  removeBackground: vi.fn(),
  addWithoutBackground: vi.fn<(itemId: string, observer: GenerationRunObserver) => Promise<void>>(async () => undefined),
  deleteItems: vi.fn(),
  showItemOnCanvas: vi.fn(),
  onFilesDrop: vi.fn<(files: ArrayLike<File>, point: Point, place?: PlaceUploads) => Promise<readonly string[]>>(async () => []),
  refuseLink: vi.fn(),
  copyText: vi.fn(),
  showMessage: vi.fn(),
  onSplitUnavailable: vi.fn(),
  createNote: vi.fn(),
  openNote: vi.fn(),
  panCanvasTo: vi.fn(),
  setChatOpen: vi.fn(),
  setNotesOpen: vi.fn(),
  notifyEdit: vi.fn(),
  openKeys: vi.fn(),
});

export const createCanvasApi = () => ({
  getView: vi.fn<CanvasEditApi['getView']>(() => ({ scale: 0.5, pan: { x: 20, y: 30 }, width: 800, height: 600 })),
  zoomToItems: vi.fn<CanvasEditApi['zoomToItems']>(() => true),
  zoomToFit: vi.fn<CanvasEditApi['zoomToFit']>(() => true),
  zoomBy: vi.fn<CanvasEditApi['zoomBy']>(),
  setScale: vi.fn<CanvasEditApi['setScale']>(scale => scale),
  keepCentered: vi.fn<CanvasEditApi['keepCentered']>(),
  centerOn: vi.fn<CanvasEditApi['centerOn']>(),
  revealItem: vi.fn<CanvasEditApi['revealItem']>(),
  setMediaPlaying: vi.fn<CanvasEditApi['setMediaPlaying']>(async () => true),
  seekMedia: vi.fn<CanvasEditApi['seekMedia']>(async (_id, seconds) => seconds),
  setSoundFocus: vi.fn<CanvasEditApi['setSoundFocus']>(),
  showPlace: vi.fn<CanvasEditApi['showPlace']>(),
  focus: vi.fn<CanvasEditApi['focus']>(),
  openTimeline: vi.fn<CanvasEditApi['openTimeline']>(() => true),
  captureFrame: vi.fn<CanvasEditApi['captureFrame']>(async () => true),
});

export const createItemEditors = (): ItemEditors => ({
  crop: { itemId: undefined, start: vi.fn(), confirm: vi.fn(), cancel: vi.fn() },
  transform: { itemId: undefined, start: vi.fn(), finish: vi.fn() },
  svg: { itemId: undefined, start: vi.fn(), close: vi.fn() },
  timeline: { isOpen: false },
});

export const canvasZoom = {
  zoomIn: vi.fn(), zoomOut: vi.fn(), zoomToFit: vi.fn(), zoomToSelection: vi.fn(), scaleStore: createValueStore(1), hasContent: true,
};

export const openNodeWorkspace = (initial: HarnessOptions = {}) => {
  const held: { workspace?: NodeWorkspace; history?: ReturnType<typeof useCanvasHistory>; session?: NodeEditSession; selectedItemIds?: string[]; viewPlace?: NodeViewPlace } = {};
  const handlers = createHarnessHandlers();
  const itemActions = createItemActions(initial.itemActions);
  const canvasApi = createCanvasApi();
  const canvasViewApiRef: { current: CanvasEditApi | null } = { current: canvasApi };
  const itemEditors = createItemEditors();
  const Harness = ({
    selectedImageIds: canvasSelection = NOTHING_SELECTED, blindTestMapping, mapModelOptions = keepModelNames, falJobs = NO_JOBS,
    presentation = false, locked = false, chatOpen = false, notesOpen = false,
    soundItemIds = null, editors: openEditors, isSuspended = false, showsDetails = false, projectName = null, hasGoogle = true,
  }: HarnessOptions) => {
    const [pickedItemIds, setPickedItemIds] = useState<string[] | null>(null);
    const selectedImageIds = pickedItemIds ?? canvasSelection;
    const history = useCanvasHistory({
      images: initial.images ?? [], paths: initial.paths ?? [], notes: initial.notes ?? [], nodeGraph: initial.nodeGraph ?? EMPTY_NODE_GRAPH,
    });
    const view = useWorkspaceView({ presentation });
    const [editors] = useState(createNodeEditors);
    const [runStore] = useState(createNodeRunStore);
    const [viewPlace] = useState(() => createNodeViewPlace(() => history.getCanvasDocument().version));
    const models = useNodeModels({
      nodes: history.nodeGraph.nodes,
      mapModelOptions, blindTestMapping, tokenHubSeedanceEnabled: true, hasJimengSeedream55: false, hasGoogle,
      imageModelId: GPT_IMAGE_26_MODEL_ID, videoModelId: KLING_V4_VIDEO_MODEL_ID, seedance2VolcengineModel: 'standard', t: translate,
    });
    const { transcribeItem } = useItemTranscription({ getCanvasDocument: history.getCanvasDocument, updateImagesMetadata: history.updateImagesMetadata, transcribe: handlers.transcribe });
    const { separateItemStems } = useStemSeparation({ getCanvasDocument: history.getCanvasDocument, setState: history.setState, separateStems: handlers.separateStems });
    const workspace = useNodeWorkspace({
      ...handlers, transcribeItem, separateItemStems, view, getCanvasDocument: history.getCanvasDocument, setState: history.setState, replaceState: history.replaceState,
      falJobs, editors, runStore, projectName, models, itemActions, isItemBusy: false, showsDetails, images: history.images, nodeGraph: history.nodeGraph, selectedImageIds,
      canvasViewApiRef, notes: history.notes, soundItemIds,
      presentation, trackpadMode: false, locked, canvasZoom, viewPlace, settingsScratchRef: NO_SCRATCH, t: translate, locale: 'en',
    });
    const session = useNodeEditSession({
      view, presentation, isSuspended, edits: workspace.nodeViewProps.edits, images: history.images, nodeGraph: history.nodeGraph,
      chat: { isOpen: chatOpen, setOpen: handlers.setChatOpen }, notes: { isOpen: notesOpen, setOpen: handlers.setNotesOpen },
      documentVersion: history.getCanvasDocument().version, canvasViewApiRef, nodeViewApiRef: workspace.nodeViewApiRef,
      openingViewportRef: workspace.nodeViewProps.openingViewportRef, selectedItemIds: selectedImageIds, selectItems: setPickedItemIds,
      editors: { ...itemEditors, ...openEditors }, setState: history.setState, onCommit: history.commit, notify: handlers.notifyEdit, t: translate,
    });
    held.session = session;
    held.selectedItemIds = selectedImageIds;
    held.workspace = workspace;
    held.history = history;
    held.viewPlace = viewPlace;
    return (
      <>
        <WorkspaceSplit
          view={workspace.view}
          canvasViewApiRef={canvasViewApiRef}
          canvas={<button type="button" data-canvas-root="true" onClick={() => workspace.view.focusItem('edit')}>Canvas</button>}
          nodes={<NodeView {...workspace.nodeViewProps} editing={session} />}
        />
        {session.chip && <BackToNodeChip chip={session.chip} isLowered={false} />}
      </>
    );
  };
  const { rerender, container, unmount } = render(<Harness {...initial} />);
  const current = (): NodeWorkspace => {
    if (!held.workspace) throw new Error('The workspace is not mounted');
    return held.workspace;
  };
  const history = (): ReturnType<typeof useCanvasHistory> => {
    if (!held.history) throw new Error('The workspace is not mounted');
    return held.history;
  };
  const setImages = (images: CanvasImage[]) => act(() => history().replaceState(state => ({ ...state, images })));
  const place = (...added: CanvasImage[]) => act(() => history().setState(state => ({ ...state, images: [...state.images, ...added] })));
  return {
    canvasApi, itemEditors,
    session: (): NodeEditSession => {
      if (!held.session) throw new Error('The workspace is not mounted');
      return held.session;
    },
    selectedItemIds: () => held.selectedItemIds,
    viewPlace: (): NodeViewPlace => {
      if (!held.viewPlace) throw new Error('The workspace is not mounted');
      return held.viewPlace;
    },
    current, history, container, unmount, handlers, itemActions, setImages, place,
    graph: () => history().getCanvasDocument().state.nodeGraph,
    update: (options: HarnessOptions) => rerender(<Harness {...options} />),
  };
};
