import type { Translate } from '../../../../localization/index.mjs';

import type { ToolEntry } from '../../services/canvasAgent/transcriptTypes';

type TranslationKey = Parameters<Translate>[0];

const TOOL_LABEL_KEYS: Record<string, TranslationKey> = {
  inspect_canvas: 'agent.tool.inspect_canvas',
  list_items: 'agent.tool.list_items',
  list_models: 'agent.tool.list_models',
  list_jobs: 'agent.tool.list_jobs',
  select_items: 'agent.tool.select_items',
  set_prompt: 'agent.tool.set_prompt',
  get_generation_settings: 'agent.tool.get_generation_settings',
  set_generation_settings: 'agent.tool.set_generation_settings',
  generate_image: 'agent.tool.generate_image',
  edit_image: 'agent.tool.edit_image',
  upscale_image: 'agent.tool.upscale_image',
  create_variations: 'agent.tool.create_variations',
  generate_video: 'agent.tool.generate_video',
  wait_for_jobs: 'agent.tool.wait_for_jobs',
  retry_job: 'agent.tool.retry_job',
  arrange_items: 'agent.tool.arrange_items',
  undo_last_change: 'agent.tool.undo_last_change',
  delete_items: 'agent.tool.delete_items',
  clear_failed_jobs: 'agent.tool.clear_failed_jobs',
  open_csv_file: 'agent.tool.open_csv_file',
  inspect_csv: 'agent.tool.inspect_csv',
  preview_csv_rows: 'agent.tool.preview_csv_rows',
  start_csv_batch: 'agent.tool.start_csv_batch',
  list_csv_batches: 'agent.tool.list_csv_batches',
  inspect_csv_batch: 'agent.tool.inspect_csv_batch',
  cancel_csv_batch: 'agent.tool.cancel_csv_batch',
  retry_csv_row: 'agent.tool.retry_csv_row',
  show_csv_result: 'agent.tool.show_csv_result',
  view_items: 'agent.tool.view_items',
  read_debug_log: 'agent.tool.read_debug_log',
  get_debug_log_entry: 'agent.tool.get_debug_log_entry',
  open_debug_log: 'agent.tool.open_debug_log',
  clear_debug_log: 'agent.tool.clear_debug_log',
  get_transcript: 'agent.tool.get_transcript',
  transcribe_item: 'agent.tool.transcribe_item',
  set_sound_captions: 'agent.tool.set_sound_captions',
  load_tools: 'agent.tool.load_tools',
  load_prompt_skill: 'agent.tool.load_prompt_skill',
  get_view: 'agent.tool.get_view',
  set_view: 'agent.tool.set_view',
  set_view_options: 'agent.tool.set_view_options',
  set_negative_prompt: 'agent.tool.set_negative_prompt',
  redo_last_change: 'agent.tool.redo_last_change',
  transform_items: 'agent.tool.transform_items',
  edit_items: 'agent.tool.edit_items',
  notes: 'agent.tool.notes',
  camera_settings: 'agent.tool.camera_settings',
  canvas_files: 'agent.tool.canvas_files',
  clear_strokes: 'agent.tool.clear_strokes',
  view_grid: 'agent.tool.view_items',
  draw_strokes: 'agent.tool.draw_strokes',
  bounding_boxes: 'agent.tool.bounding_boxes',
  video_frame: 'agent.tool.video_frame',
  media_playback: 'agent.tool.media_playback',
  separate_stems: 'agent.tool.separate_stems',
  rerun_item: 'agent.tool.rerun_item',
  render_seedance_draft: 'agent.tool.render_seedance_draft',
  edit_svg_layers: 'agent.tool.edit_svg_layers',
  layerize_image: 'agent.tool.layerize_image',
  remove_background: 'agent.tool.remove_background',
  app_storage: 'agent.tool.app_storage',
  app_chrome: 'agent.tool.app_chrome',
  delete_backup: 'agent.tool.delete_backup',
  snapshot_file: 'agent.tool.snapshot_file',
  replace_canvas: 'agent.tool.replace_canvas',
  node_graph: 'agent.tool.node_graph',
  edit_nodes: 'agent.tool.edit_nodes',
  remove_nodes: 'agent.tool.remove_nodes',
  run_node: 'agent.tool.run_node',
  workflows: 'agent.tool.workflows',
};

const RUNNING_LABEL_KEYS: Record<string, TranslationKey> = {
  generate_image: 'agent.tool.running.generate_image',
  edit_image: 'agent.tool.running.edit_image',
  upscale_image: 'agent.tool.running.upscale_image',
  create_variations: 'agent.tool.running.create_variations',
  generate_video: 'agent.tool.running.generate_video',
  wait_for_jobs: 'agent.tool.running.wait_for_jobs',
  retry_job: 'agent.tool.running.retry_job',
  delete_items: 'agent.tool.running.delete_items',
  start_csv_batch: 'agent.tool.running.start_csv_batch',
  open_csv_file: 'agent.tool.running.open_csv_file',
  view_items: 'agent.tool.running.view_items',
  transcribe_item: 'agent.tool.running.transcribe_item',
  rerun_item: 'agent.tool.running.rerun_item',
  render_seedance_draft: 'agent.tool.running.render_seedance_draft',
  edit_svg_layers: 'agent.tool.running.edit_svg_layers',
  layerize_image: 'agent.tool.running.layerize_image',
  remove_background: 'agent.tool.running.remove_background',
  app_storage: 'agent.tool.running.app_storage',
  app_chrome: 'agent.tool.running.app_chrome',
  view_grid: 'agent.tool.running.view_items',
  video_frame: 'agent.tool.running.video_frame',
  media_playback: 'agent.tool.running.media_playback',
  separate_stems: 'agent.tool.running.separate_stems',
  draw_strokes: 'agent.tool.running.draw_strokes',
  bounding_boxes: 'agent.tool.running.bounding_boxes',
  delete_backup: 'agent.tool.running.delete_backup',
  snapshot_file: 'agent.tool.running.snapshot_file',
  replace_canvas: 'agent.tool.running.replace_canvas',
  edit_nodes: 'agent.tool.running.edit_nodes',
  remove_nodes: 'agent.tool.running.remove_nodes',
  run_node: 'agent.tool.running.run_node',
  workflows: 'agent.tool.running.workflows',
  load_prompt_skill: 'agent.tool.running.load_prompt_skill',
};

const APPROVAL_TITLE_KEYS: Record<string, TranslationKey> = {
  generate_image: 'agent.approval.title.generate_image',
  edit_image: 'agent.approval.title.edit_image',
  upscale_image: 'agent.approval.title.upscale_image',
  create_variations: 'agent.approval.title.create_variations',
  generate_video: 'agent.approval.title.generate_video',
  retry_job: 'agent.approval.title.retry_job',
  delete_items: 'agent.approval.title.delete_items',
  start_csv_batch: 'agent.approval.title.start_csv_batch',
  cancel_csv_batch: 'agent.approval.title.cancel_csv_batch',
  retry_csv_row: 'agent.approval.title.retry_csv_row',
  dismiss_recovery: 'agent.approval.title.dismiss_recovery',
  clear_failed_jobs: 'agent.approval.title.clear_failed_jobs',
  clear_debug_log: 'agent.approval.title.clear_debug_log',
  replace_canvas: 'agent.approval.title.replace_canvas',
  open_canvas_file: 'agent.approval.title.open_canvas_file',
  close_canvas: 'agent.approval.title.close_canvas',
  transcribe_item: 'agent.approval.title.transcribe_item',
  separate_stems: 'agent.approval.title.separate_stems',
  delete_note: 'agent.approval.title.delete_note',
  clear_strokes: 'agent.approval.title.clear_strokes',
  rerun_item: 'agent.approval.title.rerun_item',
  render_seedance_draft: 'agent.approval.title.render_seedance_draft',
  edit_svg_layers: 'agent.approval.title.edit_svg_layers',
  layerize_image: 'agent.approval.title.layerize_image',
  remove_background: 'agent.approval.title.remove_background',
  run_node: 'agent.approval.title.run_node',
  remove_nodes: 'agent.approval.title.remove_nodes',
  delete_backup: 'backups.deleteTitle',
  delete_workflow: 'agent.approval.title.delete_workflow',
};

const CONFIRM_LABEL_KEYS: Record<string, TranslationKey> = {
  delete_items: 'agent.approval.confirmDelete',
  delete_note: 'agent.approval.confirmDelete',
  clear_strokes: 'agent.approval.confirm.clear_strokes',
  cancel_csv_batch: 'agent.approval.confirm.cancel_csv_batch',
  dismiss_recovery: 'common.dismiss',
  clear_failed_jobs: 'agent.approval.confirm.clear_failed_jobs',
  clear_debug_log: 'agent.approval.confirm.clear_debug_log',
  replace_canvas: 'agent.approval.confirm.replace_canvas',
  open_canvas_file: 'agent.approval.confirm.open_canvas_file',
  close_canvas: 'agent.approval.confirm.close_canvas',
  remove_nodes: 'agent.approval.confirm.remove_nodes',
  delete_backup: 'backups.confirmDelete',
  delete_workflow: 'agent.approval.confirmDelete',
};

const DESCRIPTION_KEYS: Record<string, TranslationKey> = {
  open_canvas_file: 'agent.approval.description.open_canvas_file',
  cancel_csv_batch: 'agent.approval.description.cancel_csv_batch',
  dismiss_recovery: 'agent.approval.description.dismiss_recovery',
  clear_failed_jobs: 'agent.approval.description.clear_failed_jobs',
  clear_debug_log: 'agent.approval.description.clear_debug_log',
  clear_strokes: 'agent.approval.description.clear_strokes',
  remove_nodes: 'agent.approval.description.remove_nodes',
  delete_backup: 'backups.deleteWarning',
  delete_workflow: 'agent.approval.description.delete_workflow',
};

const RETIRED_AREA_TOOL = /^(video_(areas|bar)|(submit|remove)_video_bar)$/;

export const getConfirmLabel = (name: string, t: Translate, count = 0): string => {
  if (name === 'delete_backup' && count > 1) return t('backups.confirmMany', { count });
  const key = CONFIRM_LABEL_KEYS[name];
  return key ? t(key) : t('agent.approval.approve');
};

export const getApprovalDescription = (name: string, count: number, t: Translate): string | null => {
  if (name === 'delete_backup' && count > 1) return t('backups.deleteManyWarning');
  const key = DESCRIPTION_KEYS[name];
  return key ? t(key, { count }) : null;
};

export const getApprovalTitle = (name: string, t: Translate, stepCount = 0): string => {
  if (name === 'delete_backup' && stepCount > 1) return t('backups.deleteManyTitle', { count: stepCount });
  if (name === 'run_node' && stepCount > 0) return t(stepCount === 1 ? 'agent.approval.steps.title.one' : 'agent.approval.steps.title', { count: stepCount });
  if (RETIRED_AREA_TOOL.test(name)) return t('agent.tool.promptArea');
  const key = APPROVAL_TITLE_KEYS[name];
  return key ? t(key) : t('agent.approval.title.generic', { name });
};

export const getToolLabel = (name: string, t: Translate, status: ToolEntry['status'] = 'done'): string => {
  if (RETIRED_AREA_TOOL.test(name)) return t('agent.tool.promptArea');
  const runningKey = RUNNING_LABEL_KEYS[name];
  if (status === 'running' && runningKey) return t(runningKey);
  if (status !== 'done' && status !== 'running' && APPROVAL_TITLE_KEYS[name]) return getApprovalTitle(name, t);
  const key = TOOL_LABEL_KEYS[name];
  return key ? t(key) : t('agent.tool.generic', { name });
};
