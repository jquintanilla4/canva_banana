import { parseTemplate, TEMPLATE_LIMITS, type WorkflowTemplate } from './nodeGraph/templates';
import { getDesktopBridge, workspaceStorageKey } from './runtimeConfig';
import { getWorkspaceSignal } from './workspaceSession';
import { isRecord } from '../utils/isRecord';

const STORAGE_KEY = 'node-templates-v1';
const FILE_VERSION = 1;
const MAX_ATTEMPTS = 3;

export type TemplateChange = (templates: readonly WorkflowTemplate[]) => readonly WorkflowTemplate[];
type TemplateSave = { ok: true; templates: WorkflowTemplate[] } | { ok: false; reason: 'full' | 'storage_failed' };

type StoredTemplates = { templates: WorkflowTemplate[]; unreadable: unknown[]; revision?: number };

const getBridge = () => (typeof window === 'undefined' ? undefined : getDesktopBridge()?.nodeTemplates);

const readEntries = (value: unknown): StoredTemplates => {
  const entries = isRecord(value) && Array.isArray(value.templates) ? value.templates : [];
  const parsed = entries.map(entry => ({ entry: entry as unknown, result: parseTemplate(entry) }));
  return {
    templates: parsed.flatMap(({ result }) => (result.ok ? [result.template] : [])),
    unreadable: parsed.flatMap(({ entry, result }) => (result.ok ? [] : [entry])),
    ...(isRecord(value) && typeof value.revision === 'number' ? { revision: value.revision } : {}),
  };
};

let setAsideFile: string | undefined;

export const getSetAsideTemplatesFile = (): string | undefined => setAsideFile;

export const forgetSetAsideTemplatesFile = (): void => { setAsideFile = undefined; };

const readStored = async (): Promise<StoredTemplates> => {
  const bridge = getBridge();
  if (bridge?.load) {
    const stored = await bridge.load();
    if (isRecord(stored) && typeof stored.setAside === 'string') setAsideFile = stored.setAside;
    return readEntries(stored);
  }
  const text = window.localStorage.getItem(workspaceStorageKey(STORAGE_KEY));
  return readEntries(text ? JSON.parse(text) : null);
};

const writeStored = async (templates: readonly unknown[], revision: number | undefined): Promise<'saved' | 'stale'> => {
  const bridge = getBridge();
  if (bridge?.save) {
    const result = await bridge.save({ templates, revision });
    return isRecord(result) && result.saved === true ? 'saved' : 'stale';
  }
  window.localStorage.setItem(workspaceStorageKey(STORAGE_KEY), JSON.stringify({ version: FILE_VERSION, templates }));
  return 'saved';
};

export const loadNodeTemplates = async (): Promise<WorkflowTemplate[] | null> => {
  try {
    return (await readStored()).templates;
  } catch {
    return null;
  }
};

const applyChange = async (change: TemplateChange): Promise<TemplateSave> => {
  const signal = getWorkspaceSignal();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { templates, unreadable, revision } = await readStored();
    const next = [...change(templates)];
    if (next.length > templates.length && next.length + unreadable.length > TEMPLATE_LIMITS.templates) return { ok: false, reason: 'full' };
    if (signal?.aborted) return { ok: false, reason: 'storage_failed' };
    if (await writeStored([...next, ...unreadable], revision) === 'saved') return { ok: true, templates: next };
  }
  return { ok: false, reason: 'storage_failed' };
};

let queue: Promise<unknown> = Promise.resolve();

export const changeNodeTemplates = (change: TemplateChange): Promise<TemplateSave> => {
  const run = queue.then(() => applyChange(change)).catch((): TemplateSave => ({ ok: false, reason: 'storage_failed' }));
  queue = run;
  return run;
};

export const subscribeToNodeTemplates = (onChange: () => void): (() => void) => {
  const handleStorage = ({ key }: StorageEvent) => {
    if (key === workspaceStorageKey(STORAGE_KEY)) onChange();
  };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
};
