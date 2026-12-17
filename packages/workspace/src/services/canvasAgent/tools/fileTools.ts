import { Type } from 'typebox';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertKnownIds } from './paidRun';

const MAX_DOWNLOAD_IDS = 200;
const MAX_REPORTED_SKIPS = 20;

const download = async (host: CanvasAgentHost, ids: readonly string[] | undefined) => {
  const targets = ids ?? host.getSnapshot().selection.selectedIds;
  if (targets.length === 0) throw new AgentToolError('nothing_to_download', 'Pass ids, or select items first.');
  assertKnownIds(host, targets);
  const outcome = await host.downloadItems([...new Set(targets)]);
  if (outcome.status === 'busy') throw new AgentToolError('download_busy', 'Another download is still running. Wait for it to finish, then try again.');
  if (outcome.status === 'cancelled') return { result: { downloaded: 0, cancelled: true, message: 'The user cancelled the download.' } };
  return {
    result: {
      downloaded: outcome.downloaded,
      ...(outcome.downloaded > 1 ? { zip: true } : {}),
      ...(outcome.skipped.length > 0 ? { skipped: outcome.skipped.slice(0, MAX_REPORTED_SKIPS).map(({ id, message }) => ({ id, message: message.slice(0, 200) })) } : {}),
    },
  };
};

const NOT_AUTO_DOWNLOAD = 'Pass nodeId of an autoDownload node. node_graph list shows the nodes, and edit_nodes add with kind autoDownload makes one.';

const WAITING_FILES_SAVED = 'The files that were waiting are being saved there already, so do not call save_now.';
const NOTHING_SAVED_YET = 'No file was waiting, so nothing was saved there now. If the user wants the files connected now in this folder, call save_now.';

const chooseSaveFolder = async (host: CanvasAgentHost, nodeId: string) => {
  const countWaiting = () => host.summarizeNode(nodeId)?.autoDownload?.waiting ?? 0;
  const waitedBefore = countWaiting();
  const status = await host.chooseSaveFolder(nodeId);
  const isSaving = waitedBefore > 0 || countWaiting() > 0;
  switch (status) {
    case 'chosen': return { result: { chosen: true, folder: host.summarizeNode(nodeId)?.autoDownload?.folder ?? null, message: `${isSaving ? WAITING_FILES_SAVED : NOTHING_SAVED_YET} Every new result of the connected nodes is saved there by itself, except for nodes listed in neverSavesNewResultsOf.` } };
    case 'cancelled': return { result: { chosen: false, cancelled: true, message: 'The user closed the folder picker without choosing.' } };
    case 'needs_user_click': return { result: { chosen: false, needsUserClick: true, message: 'The browser blocked the picker. Ask the user to press Choose folder on the node.' } };
    case 'unknown_node': throw new AgentToolError('not_an_auto_download_node', NOT_AUTO_DOWNLOAD);
    default: throw new AgentToolError('folder_not_chosen', 'The folder could not be used. Ask the user to choose another one on the node.');
  }
};

const saveNow = (host: CanvasAgentHost, nodeId: string) => {
  switch (host.saveNodeFiles(nodeId)) {
    case 'saving': return { result: { saving: true, message: 'Saving started. node_graph get shows lastFile when it is done, or problem.' } };
    case 'bypassed': throw new AgentToolError('bypassed', 'This node is bypassed, so it saves nothing. Use edit_nodes unbypass first, if the user wants that.');
    case 'no_folder': throw new AgentToolError('no_folder', 'This node has no folder yet. Use choose_save_folder first.');
    case 'nothing_to_save': throw new AgentToolError('nothing_to_save', 'Nothing wired into this node has a file yet. It saves by itself when a result arrives.');
    default: throw new AgentToolError('not_an_auto_download_node', NOT_AUTO_DOWNLOAD);
  }
};

const requireNodeId = (nodeId: string | undefined): string => {
  if (nodeId === undefined) throw new AgentToolError('missing_node_id', NOT_AUTO_DOWNLOAD);
  return nodeId;
};

export const canvasFilesTool = defineTool({
  name: 'canvas_files',
  toolClass: 'free',
  description: 'Move files between the canvas and the computer. download saves the original files of ids (or the selection) to the computer; several items arrive as one ZIP, and SVGs ask the user for a format. open_upload_picker opens the file picker so the user can add files; picked files appear on the canvas as new items. Browsers only open the picker right after the user clicks, so it may report needs_user_click: then ask the user to press Upload in the toolbar. choose_save_folder opens the folder picker for the autoDownload node nodeId, where only the user can choose; save_now saves what is wired into that node again, which is only needed when the user asks, since new results save by themselves.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('download'), Type.Literal('open_upload_picker'), Type.Literal('choose_save_folder'), Type.Literal('save_now')]),
    nodeId: Type.Optional(Type.String({ maxLength: 128 })),
    ids: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_DOWNLOAD_IDS })),
  }),
  run: async ({ action, ids, nodeId }, { host }) => {
    if (action === 'download') return download(host, ids);
    if (action === 'choose_save_folder') return chooseSaveFolder(host, requireNodeId(nodeId));
    if (action === 'save_now') return saveNow(host, requireNodeId(nodeId));
    const opened = host.openUploadPicker();
    return {
      result: opened === 'opened'
        ? { opened: true, message: 'The file picker is open. Picked files will appear on the canvas.' }
        : { opened: false, needsUserClick: true, message: 'The browser blocked the picker. Ask the user to press Upload in the toolbar.' },
    };
  },
});
