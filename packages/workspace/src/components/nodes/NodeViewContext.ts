import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { AutoDownloads } from '../../hooks/useAutoDownloads';
import type { EditRequest } from '../../hooks/useNodeEditSession';
import type { NodeGraphEdits } from '../../hooks/useNodeGraphEdits';
import type { NodeModels } from '../../hooks/useNodeModels';
import type { LiveTexts } from '../../hooks/useNodeRunner';
import type { GraphView } from '../../services/nodeGraph/deriveGraph';
import type { FalModelMode } from '../../services/modelConfig';
import type { NodeEditors } from '../../services/nodeGraph/nodeEditors';
import type { ItemToolChoice } from '../../services/nodeGraph/newNodes';
import type { NodeLod } from '../../services/nodeGraph/nodeViewport';
import type { NotePin, NotePins } from '../../services/nodeGraph/notePins';
import type { NodeInputPortId, NodePortType } from '../../services/nodeGraph/types';
import type { SeedanceFinalResolution } from '../../services/seedanceDraft/draft';
import type { CanvasImage } from '../../types';
import type { ValueStore } from '../../utils/valueStore';
import type { SoundFocus } from '../Canvas';

export type NodeItemCommands = {
  toggleFavorite: (itemId: string) => void;
  download: (itemId: string) => void;
  duplicate: (itemId: string) => void;
  copyPrompt: (itemId: string) => void;
  sendToPromptBar: (itemId: string) => void;
  getSendBlockReason: (itemId: string) => string | null;
  resize: (itemId: string) => void;
  removeBackground: (itemId: string) => void;
  showOnCanvas: (itemId: string) => void;
  remove: (itemId: string) => void;
  setPlaying: (itemId: string, isPlaying: boolean, fromSeconds?: number) => void;
  setSoundFocus: (focus: SoundFocus) => void;
  seek: (itemId: string, seconds: number) => void;
  captureFrame: (itemId: string) => void;
  retryLastFrame: (itemId: string) => void;
  transcribe: (itemId: string) => void;
  renderDraft: (itemId: string, resolution: SeedanceFinalResolution, recoveryId?: string) => void;
  clearDraftRender: (itemId: string, resolution: SeedanceFinalResolution) => void;
  addNote: (nodeId: string) => void;
  openNote: (noteId: string) => void;
};

export type NodeItemStates = {
  downloadingLastFrames: ReadonlySet<string>;
  transcribingIds: ReadonlySet<string>;
  soundItemIds: ReadonlySet<string> | null;
  notePins: NotePins;
};

type PortRef = { nodeId: string; port?: NodeInputPortId };

export type NodeActions = {
  edits: NodeGraphEdits;
  editors: NodeEditors;
  editedNode: ValueStore<string | null>;
  renamingNode: ValueStore<string | null>;
  startRenaming: (nodeId: string) => void;
  nameNode: (nodeId: string, name: string | null) => void;
  items: NodeItemCommands;
  run: (nodeId: string) => void;
  cancelRun: (nodeId: string) => void;
  dismissInterrupted: (nodeId: string) => void;
  liveTexts: ValueStore<LiveTexts>;
  autoDownloads: AutoDownloads;
  openKeys?: () => void;
  addToolFor: (nodeId: string, itemId: string, tool: ItemToolChoice) => void;
  writeFrom: (nodeId: string) => void;
  runWithInputs: (nodeId: string) => void;
  groupNodes: (nodeId: string) => void;
  setBypass: (nodeId: string, isBypassed: boolean) => void;
  ungroup: (groupId: string) => void;
  saveWorkflow: (nodeId: string) => void;
  startEdit: (request: EditRequest) => void;
  chooseFile: (slotId: string) => void;
  copyText: (text: string) => void;
  addFromPort: (port: PortRef, anchor: Element) => void;
  goToNode: (nodeId: string) => void;
  toggleFold: (nodeId: string) => void;
  changeMode: (nodeId: string, mode: FalModelMode) => void;
  replaceFile: (nodeId: string) => void;
  removeNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  removeWire: (edgeId: string) => void;
};

export type NodeViewData = {
  view: GraphView | null;
  images: CanvasImage[];
  models: NodeModels;
  isItemBusy: boolean;
  showsDetails: boolean;
  itemStates: NodeItemStates;
};

export type ConnectingWire = { side: 'output' | 'input'; nodeId: string; types: readonly NodePortType[] };

const NodeActionsContext = createContext<NodeActions | null>(null);
const NodeViewDataContext = createContext<NodeViewData | null>(null);
const NodeNotesContext = createContext<NotePins>({});
const ConnectingWireContext = createContext<ConnectingWire | null>(null);
const NodeLodContext = createContext<NodeLod>('full');
const EditingNodeContext = createContext<string | null>(null);

export const NodeActionsProvider = NodeActionsContext.Provider;
export const NodeViewDataProvider = NodeViewDataContext.Provider;
export const NodeNotesProvider = NodeNotesContext.Provider;
export const ConnectingWireProvider = ConnectingWireContext.Provider;
export const NodeLodProvider = NodeLodContext.Provider;
export const EditingNodeProvider = EditingNodeContext.Provider;

const requireValue = <Value>(value: Value | null): Value => {
  if (value === null) throw new Error('Nodes must be rendered inside the node view');
  return value;
};

export const useNodeActions = (): NodeActions => requireValue(useContext(NodeActionsContext));
export const useNodeViewData = (): NodeViewData => requireValue(useContext(NodeViewDataContext));
export const useNodeNotes = (nodeId: string): readonly NotePin[] | undefined => useContext(NodeNotesContext)[nodeId];
export const useConnectingWire = (): ConnectingWire | null => useContext(ConnectingWireContext);
export const useNodeLod = (): NodeLod => useContext(NodeLodContext);
export const useIsEditingNode = (nodeId: string): boolean => useContext(EditingNodeContext) === nodeId;

export const useIsStored = (store: ValueStore<string | null>, nodeId: string): boolean => (
  useSyncExternalStore(store.subscribe, useCallback(() => store.get() === nodeId, [store, nodeId]))
);
export const useIsEditedNode = (nodeId: string): boolean => useIsStored(useNodeActions().editedNode, nodeId);
