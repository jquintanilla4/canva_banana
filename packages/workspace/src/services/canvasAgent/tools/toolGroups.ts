import type { ChatTranscriptEntry } from '../transcriptTypes';

export const LOAD_TOOLS_NAME = 'load_tools';

export const CORE_TOOL_NAMES: readonly string[] = [
  'inspect_canvas',
  'list_items',
  'list_models',
  'view_items',
  'select_items',
  'set_prompt',
  'set_negative_prompt',
  'get_generation_settings',
  'set_generation_settings',
  'generate_image',
  'edit_image',
  'upscale_image',
  'generate_video',
  'wait_for_jobs',
  'undo_last_change',
  'redo_last_change',
  'delete_items',
];

export type ToolGroup = { name: string; summary: string; tools: readonly string[] };

export const TOOL_GROUPS: readonly ToolGroup[] = [
  { name: 'jobs', summary: 'make variations, run a generated item again with its saved inputs, render a draft video as a final video, list and retry generation jobs', tools: ['list_jobs', 'retry_job', 'create_variations', 'rerun_item', 'render_seedance_draft'] },
  { name: 'edit', summary: 'move, resize, rotate, duplicate or crop items, change their pixel size, add or remove favorites (stars), change which items are drawn in front', tools: ['transform_items', 'edit_items'] },
  { name: 'draw', summary: 'draw strokes on a picture to mark what an edit should change (circle, arrow, scribble), clear strokes, place bounding boxes that say what goes where in the next image', tools: ['view_grid', 'draw_strokes', 'clear_strokes', 'bounding_boxes'] },
  { name: 'media', summary: 'save or download a video frame (first, last, current or at a time), assign or remove a start, end or reference frame, download a trimmed video copy, play, pause or jump to a time in a video or audio item, separate an audio or video item into multiple audio stems; fetch a missing last frame again', tools: ['video_frame', 'media_playback', 'separate_stems'] },
  { name: 'image_extras', summary: 'inspect and edit SVG layers locally, split an image into layers, remove an image background', tools: ['edit_svg_layers', 'layerize_image', 'remove_background'] },
  { name: 'files', summary: 'download items to the computer, choose the folder of an Auto download node, open the upload picker, save or export the canvas file, autosave, list, restore or delete one or more backups, open a canvas file or close the open one', tools: ['canvas_files', 'snapshot_file', 'delete_backup', 'replace_canvas'] },
  { name: 'camera', summary: 'read and change the camera, lens and focal length added to prompts', tools: ['camera_settings'] },
  { name: 'nodes', summary: 'work in the node view: read how nodes are wired and what they use as inputs, add image, video, text and tool nodes (upscale, remove background, split into layers, crop, resize, rotate, flip, capture a frame, trim, audio from video, separate audio stems, transcribe), Auto download nodes that save every new result to a folder, wire items and nodes into them, change a node\'s prompt, model, settings, camera and drawn mask, pick a result, copy, move, tidy or remove nodes, change the order of inputs, group, name and colour nodes, run a node, a group or the whole workflow, have a language model write text, list, add, save, rename or delete saved workflows (My workflows)', tools: ['node_graph', 'edit_nodes', 'remove_nodes', 'run_node', 'workflows'] },
  { name: 'notes', summary: 'list, add, edit, show and delete the user\'s notes, on the canvas or on any node', tools: ['notes'] },
  { name: 'organize', summary: 'arrange canvas items into groups or grids, clear failed jobs or dismiss a specific recovery from the queue', tools: ['arrange_items', 'clear_failed_jobs'] },
  { name: 'csv', summary: 'batch image generation from a CSV file', tools: ['open_csv_file', 'inspect_csv', 'preview_csv_rows', 'start_csv_batch', 'list_csv_batches', 'inspect_csv_batch', 'cancel_csv_batch', 'retry_csv_row', 'show_csv_result'] },
  { name: 'debug_log', summary: 'read, open, or clear the generation debug log (requests, errors, successful results)', tools: ['read_debug_log', 'get_debug_log_entry', 'open_debug_log', 'clear_debug_log'] },
  { name: 'view', summary: 'move and zoom the canvas or the node view, focus items, read what is on screen, turn view options on or off', tools: ['get_view', 'set_view', 'set_view_options'] },
  { name: 'app', summary: 'inspect storage, clear cache or clean temporary files, switch between the canvas, split and node views, show how an item was made in the node view, show or hide node settings and the node map, open or close panels and windows (notes, queue, backups, debug log, Storage, Manage Keys, app icon, Jimeng setup, About), open a tool to draw a mask or edit an item for a node, presentation mode, app language, and the drawing tool, brush size and colour', tools: ['app_chrome', 'app_storage'] },
  { name: 'captions', summary: 'Sound Captions for deaf and hard of hearing users: turn it on or off, read or make transcripts of speech', tools: ['get_transcript', 'transcribe_item', 'set_sound_captions'] },
];

export const TOOL_GROUP_NAMES: readonly string[] = TOOL_GROUPS.map(group => group.name);

const groupByTool = new Map(TOOL_GROUPS.flatMap(group => group.tools.map(tool => [tool, group.name] as const)));

export const groupOfTool = (toolName: string): string | undefined => groupByTool.get(toolName);

const parseLoadedGroups = (args: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(args);
    const groups = parsed && typeof parsed === 'object' ? (parsed as { groups?: unknown }).groups : undefined;
    return Array.isArray(groups) ? groups.filter((group): group is string => typeof group === 'string') : [];
  } catch {
    return [];
  }
};

export const groupsFromEntries = (entries: readonly ChatTranscriptEntry[]): string[] => {
  const groups = new Set<string>();
  entries.forEach(entry => {
    if (entry.kind !== 'tool') return;
    const group = groupOfTool(entry.name);
    if (group) groups.add(group);
    if (entry.name === LOAD_TOOLS_NAME && entry.status === 'done') parseLoadedGroups(entry.args).forEach(name => groups.add(name));
  });
  return TOOL_GROUP_NAMES.filter(name => groups.has(name));
};

export const describeToolGroups = () => TOOL_GROUPS.map(group => `${group.name}: ${group.summary}`).join('\n');

export const partitionTools = <T extends { name: string }>(tools: readonly T[]): { coreTools: T[]; groupTools: Record<string, T[]> } => {
  const groupTools: Record<string, T[]> = Object.fromEntries(TOOL_GROUP_NAMES.map(name => [name, []]));
  const coreTools: T[] = [];
  tools.forEach(tool => {
    const group = groupOfTool(tool.name);
    if (group) groupTools[group].push(tool);
    else coreTools.push(tool);
  });
  return { coreTools, groupTools };
};
