import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { UiMessage } from '../localization/uiMessage';
import { canChooseSaveFolder, checkSaveFolder, chooseSaveFolder, saveItem, type FolderChoice, type FolderProblem } from '../services/autoDownload/saveFolders';
import { isBypassed } from '../services/nodeGraph/bypass';
import { findArrivals, listAutoDownloadNodes, listConnectedItemIds, listDeliveredItemIds, NOTHING_SEEN, rememberOpened, type AutoDownloadMemory } from '../services/nodeGraph/autoDownloads';
import type { NodeGraphState, SaveFolder } from '../services/nodeGraph/types';
import type { CanvasImage } from '../types';
import { createValueStore, type ValueStore } from '../utils/valueStore';
import type { NodeGraphEdits } from './useNodeGraphEdits';

export type AutoDownloadState = { isSaving: boolean; waiting: number; savedCount: number; lastFile?: string; problem?: FolderProblem | 'failed' };

export type SaveNowResult = 'saving' | 'nothing_to_save' | 'no_folder' | 'bypassed' | 'unknown_node';

export type AutoDownloads = {
  store: ValueStore<ReadonlyMap<string, AutoDownloadState>>;
  choosesFolder: boolean;
  chooseFolder: (nodeId: string) => Promise<FolderChoice['status'] | 'unknown_node'>;
  allow: (nodeId: string) => Promise<void>;
  saveNow: (nodeId: string) => SaveNowResult;
};

type AutoDownloadsArgs = {
  edits: NodeGraphEdits;
  images: readonly CanvasImage[];
  nodeGraph: NodeGraphState;
  documentVersion: number;
  showMessage: (message: UiMessage) => void;
};

type DownloadNode = { folder?: SaveFolder; waiting: CanvasImage[]; isBypassed: boolean };
type Session = { version: number; memory: AutoDownloadMemory; nodes: Map<string, DownloadNode> };

export const IDLE_AUTO_DOWNLOAD: AutoDownloadState = { isSaving: false, waiting: 0, savedCount: 0 };

const NO_STATES: ReadonlyMap<string, AutoDownloadState> = new Map();

const PROBLEM_MESSAGES = {
  missing: 'nodes.autoDownload.toast.missing',
  unknown: 'nodes.autoDownload.toast.chooseFolder',
  needs_permission: 'nodes.autoDownload.toast.permission',
  failed: 'nodes.autoDownload.toast.failed',
} as const;

export function useAutoDownloads(args: AutoDownloadsArgs): AutoDownloads {
  const { images, nodeGraph, documentVersion } = args;
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const [store] = useState(() => createValueStore(NO_STATES));
  const session = useRef<Session | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const { sync, downloads } = useMemo(() => {
    const choosesFolder = canChooseSaveFolder();

    const change = (owner: Session, nodeId: string, update: Partial<AutoDownloadState>) => {
      if (session.current !== owner || !owner.nodes.has(nodeId)) return;
      const states = new Map(store.get());
      states.set(nodeId, { ...IDLE_AUTO_DOWNLOAD, ...states.get(nodeId), ...update });
      store.set(states);
    };

    const tell = (problem: FolderProblem | 'failed') => latest.current.showMessage({ key: PROBLEM_MESSAGES[problem] });

    const saveWaiting = async (owner: Session, nodeId: string) => {
      const node = owner.nodes.get(nodeId);
      if (!node || node.isBypassed || node.waiting.length === 0) return;
      change(owner, nodeId, { isSaving: true, problem: undefined });
      let problem: AutoDownloadState['problem'];
      const tried = new Set<string>();
      const findNext = () => (node.isBypassed || (problem && problem !== 'failed') ? undefined : node.waiting.find(({ id }) => !tried.has(id)));
      for (let item = findNext(); item; item = findNext()) {
        const { id: itemId, file: savedFile } = item;
        tried.add(itemId);
        const outcome = await saveItem(item, node.folder);
        if (outcome.status === 'saved') {
          node.waiting = node.waiting.filter(({ id, file }) => id !== itemId || file !== savedFile);
          change(owner, nodeId, { waiting: node.waiting.length, savedCount: (store.get().get(nodeId)?.savedCount ?? 0) + 1, lastFile: outcome.fileName });
        } else problem = outcome.status;
      }
      change(owner, nodeId, { isSaving: false, waiting: node.waiting.length, problem });
      if (problem) tell(problem);
    };

    const enqueue = (owner: Session, nodeId: string, items: readonly CanvasImage[]) => {
      const node = owner.nodes.get(nodeId);
      if (!node) return;
      const added = new Map(items.map(item => [item.id, item]));
      const known = node.waiting.map(item => added.get(item.id) ?? item);
      node.waiting = [...known, ...items.filter(({ id }) => !known.some(item => item.id === id))];
      change(owner, nodeId, { waiting: node.waiting.length });
      if (choosesFolder && !node.folder) return;
      queue.current = queue.current.then(() => saveWaiting(owner, nodeId));
    };

    const check = async (owner: Session, nodeId: string, folder: SaveFolder) => {
      const status = await checkSaveFolder(folder);
      if (status !== 'ready' && owner.nodes.get(nodeId)?.folder?.id === folder.id) change(owner, nodeId, { problem: status });
    };

    const updateNodes = (owner: Session) => {
      const { view } = latest.current.edits.read();
      const nodes = listAutoDownloadNodes(view);
      const ids = new Set(nodes.map(({ id }) => id));
      [...owner.nodes.keys()].filter(id => !ids.has(id)).forEach(id => owner.nodes.delete(id));
      if ([...store.get().keys()].some(id => !ids.has(id))) store.set(new Map([...store.get()].filter(([id]) => ids.has(id))));
      nodes.forEach(saver => {
        const { id, node: { folder } } = saver;
        const known = owner.nodes.get(id);
        const wasBypassed = known?.isBypassed ?? false;
        if (known) known.isBypassed = isBypassed(saver);
        if (known && known.waiting.length > 0) {
          const connected = listConnectedItemIds(view, id);
          const waiting = known.waiting.filter(item => connected.has(item.id));
          if (waiting.length < known.waiting.length) {
            known.waiting = waiting;
            change(owner, id, { waiting: waiting.length });
          }
        }
        if (known && known.folder?.id === folder?.id) {
          if (wasBypassed && !known.isBypassed && known.waiting.length > 0) enqueue(owner, id, []);
          return;
        }
        if (known) known.folder = folder;
        else owner.nodes.set(id, { waiting: [], folder, isBypassed: isBypassed(saver) });
        change(owner, id, { problem: undefined });
        if (!choosesFolder || !folder) return;
        if (known && known.waiting.length > 0) enqueue(owner, id, []);
        else void check(owner, id, folder);
      });
    };

    const sync = () => {
      const { documentVersion: version, edits, nodeGraph: graph } = latest.current;
      const isNewProject = session.current?.version !== version;
      if (isNewProject) {
        session.current = { version, memory: NOTHING_SEEN, nodes: new Map() };
        store.set(NO_STATES);
      }
      const { current: owner } = session;
      if (!owner || (owner.nodes.size === 0 && !graph.nodes.some(({ kind }) => kind === 'autoDownload'))) return;
      const { view, images: items } = edits.read();
      updateNodes(owner);
      if (isNewProject) {
        owner.memory = rememberOpened(view);
        return;
      }
      const { arrivals, memory } = findArrivals(view, owner.memory, new Set(items.filter(({ isCopy }) => isCopy).map(({ id }) => id)));
      owner.memory = memory;
      if (arrivals.length === 0) return;
      const itemsById = new Map(items.map(item => [item.id, item]));
      const needsFolder = arrivals.some(({ nodeId, isFirst }) => choosesFolder && !isFirst && !owner.nodes.get(nodeId)?.folder);
      new Set(arrivals.map(({ nodeId }) => nodeId)).forEach(nodeId => enqueue(
        owner, nodeId, arrivals.flatMap(arrival => (arrival.nodeId === nodeId ? itemsById.get(arrival.itemId) ?? [] : [])),
      ));
      if (needsFolder) tell('unknown');
    };

    const findNode = (id: string) => {
      const { edits } = latest.current;
      const nodeId = edits.resolve(id);
      return listAutoDownloadNodes(edits.read().view).find(node => node.id === nodeId);
    };

    const saveNow = (id: string): SaveNowResult => {
      sync();
      const node = findNode(id);
      const { current: owner } = session;
      const known = node && owner?.nodes.get(node.id);
      if (!node || !owner || !known) return 'unknown_node';
      if (known.isBypassed) return 'bypassed';
      if (choosesFolder && !node.node.folder) return 'no_folder';
      const { view, images: items } = latest.current.edits.read();
      const delivered = new Set(listDeliveredItemIds(view, node.id));
      const chosen = known.waiting.length > 0 ? known.waiting : items.filter(item => delivered.has(item.id));
      if (chosen.length === 0) return 'nothing_to_save';
      enqueue(owner, node.id, chosen);
      return 'saving';
    };

    const api: AutoDownloads = {
      store,
      choosesFolder,
      saveNow,
      chooseFolder: async (id: string) => {
        if (!findNode(id)) return 'unknown_node';
        const { version } = latest.current.edits.read();
        const choice = await chooseSaveFolder();
        if (choice.status !== 'chosen') return choice.status;
        const { edits } = latest.current;
        const node = findNode(id);
        if (!node || edits.read().version !== version) return 'unknown_node';
        if (node.node.folder?.id === choice.folder.id) {
          if (session.current?.nodes.get(node.id)?.waiting.length) saveNow(node.id);
          else if (session.current) change(session.current, node.id, { problem: undefined });
        } else edits.update(node.id, { folder: choice.folder });
        return choice.status;
      },
      allow: async (id: string) => {
        const node = findNode(id);
        const { current: owner } = session;
        if (!node?.node.folder || !owner) return;
        const status = await checkSaveFolder(node.node.folder, true);
        change(owner, node.id, { problem: status === 'ready' ? undefined : status });
        if (status === 'ready') enqueue(owner, node.id, []);
      },
    };
    return { sync, downloads: api };
  }, [store]);

  useEffect(() => { sync(); }, [documentVersion, images, nodeGraph, sync]);

  return downloads;
}
