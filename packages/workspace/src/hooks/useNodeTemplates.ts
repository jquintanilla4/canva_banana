import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MessageKey, Translate } from '../../../localization/index.mjs';
import { clickDownloadLink } from '../services/canvasMediaArchiveIO';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import {
  cleanTemplateName, createTemplate, parseTemplateFile, serializeTemplateFile, TEMPLATE_LIMITS, type TemplateProblem, type WorkflowTemplate,
} from '../services/nodeGraph/templates';
import type { GraphNode } from '../services/nodeGraph/types';
import { changeNodeTemplates, forgetSetAsideTemplatesFile, getSetAsideTemplatesFile, loadNodeTemplates, subscribeToNodeTemplates, type TemplateChange } from '../services/nodeTemplateService';
import type { Point } from '../types';
import { createValueStore, type ValueStore } from '../utils/valueStore';
import type { NodeGraphEdits } from './useNodeGraphEdits';
import type { NodeModels } from './useNodeModels';

type WorkflowList = { status: 'loading' | 'ready' | 'unreadable'; templates: readonly WorkflowTemplate[]; setAsideFile?: string };
export type WorkflowProblem = TemplateProblem | 'full' | 'storage_failed' | 'not_found' | 'name_required' | 'locked';
export type WorkflowChange = { ok: true; template: WorkflowTemplate } | { ok: false; reason: WorkflowProblem };
type WorkflowInsert = { ok: true; template: WorkflowTemplate; nodeIds: string[]; unavailableIds: string[] } | { ok: false; reason: WorkflowProblem };

export type NodeTemplates = {
  store: ValueStore<WorkflowList>;
  refresh: () => Promise<WorkflowList>;
  acknowledgeSetAsideFile: () => void;
  suggestName: () => string;
  getShownName: (template: WorkflowTemplate) => string;
  save: (nodeIds: readonly string[], name: string) => Promise<WorkflowChange>;
  insert: (templateId: string, center: Point) => WorkflowInsert;
  rename: (templateId: string, name: string) => Promise<WorkflowChange>;
  remove: (templateId: string) => Promise<WorkflowChange>;
  importFile: (file: File) => Promise<WorkflowChange>;
  exportFile: (templateId: string) => string | null;
};

type NodeTemplatesArgs = { edits: NodeGraphEdits; editors: NodeEditors; models: NodeModels; isLocked: boolean; t: Translate };

const PROBLEM_KEYS: Record<WorkflowProblem, MessageKey> = {
  nothing_to_save: 'nodes.workflows.problem.nothingToSave',
  too_large: 'nodes.workflows.problem.tooLarge',
  malformed: 'nodes.workflows.problem.malformed',
  newer_version: 'nodes.workflows.problem.newerVersion',
  full: 'nodes.workflows.problem.full',
  storage_failed: 'nodes.workflows.problem.storageFailed',
  not_found: 'nodes.workflows.problem.notFound',
  name_required: 'nodes.workflows.problem.nameRequired',
  locked: 'nodes.blocked.canvas_edit',
};

export const describeWorkflowProblem = (reason: WorkflowProblem, t: Translate): string => t(PROBLEM_KEYS[reason], reason === 'full' ? { limit: TEMPLATE_LIMITS.templates } : undefined);

const refuse = (reason: WorkflowProblem): { ok: false; reason: WorkflowProblem } => ({ ok: false, reason });

const usesUnavailableModel = (node: GraphNode, models: NodeModels): boolean => {
  if (node.kind === 'aiText') {
    const { status, list } = models.writingModels;
    return status === 'ready' && list !== null && !list.models.some(({ id }) => id === node.llmModelId);
  }
  if ((node.kind !== 'generate' && node.kind !== 'imageTool') || !node.recipe) return false;
  const options = node.kind === 'generate' ? models.list(node.recipe) : models.listToolModels(node.tool, node.recipe);
  const selectedId = models.getSelectedId(node.recipe);
  return options.find(({ value }) => value === selectedId)?.disabled === true;
};

const toFileName = (name: string): string => `${name.replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '').trim() || 'workflow'}.json`;

const RELEASE_FILE_MS = 1_000;

export function useNodeTemplates(args: NodeTemplatesArgs): NodeTemplates {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const [store] = useState(() => createValueStore<WorkflowList>({ status: 'loading', templates: [] }));

  const templates = useMemo<NodeTemplates>(() => {
    const find = (templateId: string) => store.get().templates.find(({ id }) => id === templateId);

    const show = (list: WorkflowList) => {
      const setAsideFile = getSetAsideTemplatesFile();
      store.set(setAsideFile ? { ...list, setAsideFile } : list);
    };

    const refresh = async (): Promise<WorkflowList> => {
      const loaded = await loadNodeTemplates();
      show(loaded ? { status: 'ready', templates: loaded } : { status: 'unreadable', templates: [] });
      return store.get();
    };

    const change = async (update: TemplateChange): Promise<'saved' | WorkflowProblem> => {
      const result = await changeNodeTemplates(update);
      if (result.ok === false) return result.reason;
      show({ status: 'ready', templates: result.templates });
      return 'saved';
    };

    const addTemplate = async (template: WorkflowTemplate): Promise<WorkflowChange> => {
      const outcome = await change(current => [template, ...current]);
      return outcome === 'saved' ? { ok: true, template } : refuse(outcome);
    };

    const changeOne = async (templateId: string, update: (template: WorkflowTemplate) => WorkflowTemplate | null): Promise<WorkflowChange> => {
      let found: WorkflowTemplate | undefined;
      const outcome = await change(current => {
        found = current.find(({ id }) => id === templateId);
        return current.flatMap(template => (template.id === templateId ? update(template) ?? [] : [template]));
      });
      if (outcome !== 'saved') return refuse(outcome);
      return found ? { ok: true, template: update(found) ?? found } : refuse('not_found');
    };

    const getShownName = ({ name }: WorkflowTemplate): string => latest.current.models.scrub(name);

    return {
      store,
      refresh,
      acknowledgeSetAsideFile: () => {
        const { setAsideFile, ...list } = store.get();
        if (!setAsideFile) return;
        forgetSetAsideTemplatesFile();
        store.set(list);
      },
      getShownName,
      suggestName: () => {
        const { t } = latest.current;
        const taken = new Set(store.get().templates.map(({ name }) => name));
        const nameOf = (number: number) => t('nodes.workflows.defaultName', { number });
        const number = Array.from({ length: taken.size + 1 }, (_, index) => index + 1).find(candidate => !taken.has(nameOf(candidate))) ?? taken.size + 1;
        return nameOf(number);
      },
      save: async (nodeIds, name) => {
        const { edits, editors } = latest.current;
        const cleanName = cleanTemplateName(name);
        if (!cleanName) return refuse('name_required');
        editors.flush();
        const { view } = edits.read();
        const result = createTemplate(view, nodeIds.flatMap(id => edits.resolve(id) ?? []), { id: crypto.randomUUID(), name: cleanName, createdAt: Date.now() });
        return result.ok === false ? refuse(result.reason) : addTemplate(result.template);
      },
      insert: (templateId, center) => {
        const { edits, editors, isLocked, models } = latest.current;
        const template = find(templateId);
        if (!template) return refuse('not_found');
        if (isLocked) return refuse('locked');
        editors.flush();
        const nodeIds = edits.insertTemplate(template, center);
        return { ok: true, template, nodeIds, unavailableIds: template.nodes.flatMap((node, index) => (usesUnavailableModel(node, models) ? [nodeIds[index]] : [])) };
      },
      rename: async (templateId, name) => {
        const cleanName = cleanTemplateName(name);
        return cleanName ? changeOne(templateId, template => ({ ...template, name: cleanName })) : refuse('name_required');
      },
      remove: templateId => changeOne(templateId, () => null),
      importFile: async file => {
        if (file.size > TEMPLATE_LIMITS.bytes * 2) return refuse('too_large');
        const text = await file.text().catch(() => null);
        if (text === null) return refuse('malformed');
        const result = parseTemplateFile(text, () => crypto.randomUUID());
        return result.ok === false ? refuse(result.reason) : addTemplate(result.template);
      },
      exportFile: templateId => {
        const template = find(templateId);
        if (!template) return null;
        const fileName = toFileName(getShownName(template));
        const url = URL.createObjectURL(new Blob([serializeTemplateFile(template)], { type: 'application/json' }));
        clickDownloadLink(url, fileName);
        setTimeout(() => URL.revokeObjectURL(url), RELEASE_FILE_MS);
        return fileName;
      },
    };
  }, [store]);

  useEffect(() => {
    void templates.refresh();
    return subscribeToNodeTemplates(() => { void templates.refresh(); });
  }, [templates]);

  return templates;
}
