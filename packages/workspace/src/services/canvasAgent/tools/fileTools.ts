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

export const canvasFilesTool = defineTool({
  name: 'canvas_files',
  toolClass: 'free',
  description: 'Move files between the canvas and the computer. download saves the original files of ids (or the selection) to the computer; several items arrive as one ZIP, and SVGs ask the user for a format. open_upload_picker opens the file picker so the user can add files; picked files appear on the canvas as new items. Browsers only open the picker right after the user clicks, so it may report needs_user_click: then ask the user to press Upload in the toolbar.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('download'), Type.Literal('open_upload_picker')]),
    ids: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_DOWNLOAD_IDS })),
  }),
  run: async ({ action, ids }, { host }) => {
    if (action === 'download') return download(host, ids);
    const opened = host.openUploadPicker();
    return {
      result: opened === 'opened'
        ? { opened: true, message: 'The file picker is open. Picked files will appear on the canvas.' }
        : { opened: false, needsUserClick: true, message: 'The browser blocked the picker. Ask the user to press Upload in the toolbar.' },
    };
  },
});
