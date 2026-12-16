import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATE_LIMITS, type WorkflowTemplate } from '../nodeGraph/templates';
import { changeNodeTemplates, loadNodeTemplates } from '../nodeTemplateService';

const KEY = 'node-templates-v1';
const template = (id: string, name = `Workflow ${id}`): WorkflowTemplate => ({
  id, name, createdAt: 1, nodes: [{ id: 'n1', kind: 'text', text: 'hello' }], edges: [], positions: { n1: { x: 0, y: 0 } }, groups: [],
});
const add = (id: string) => changeNodeTemplates(current => [template(id), ...current]);
const readWeb = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { templates: unknown[] } | null;

const installDesktop = (initial: unknown[] = []) => {
  const disk = { templates: initial, revision: 0 };
  const bridge = {
    load: vi.fn(async () => structuredClone(disk)),
    save: vi.fn(async (payload: { templates: unknown[]; revision: number }) => {
      if (payload.revision !== disk.revision) return { saved: false, revision: disk.revision };
      disk.templates = structuredClone(payload.templates);
      disk.revision += 1;
      return { saved: true, revision: disk.revision };
    }),
  };
  Object.defineProperty(window, 'canvaBananaDesktop', { configurable: true, value: { nodeTemplates: bridge } });
  return { disk, bridge };
};

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => {
  Reflect.deleteProperty(window, 'canvaBananaDesktop');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('saved workflows on the web', () => {
  it('keeps workflows in this browser, newest first', async () => {
    expect(await loadNodeTemplates()).toEqual([]);
    expect(await add('a')).toEqual({ ok: true, templates: [template('a')] });
    await add('b');
    expect((await loadNodeTemplates())?.map(({ id }) => id)).toEqual(['b', 'a']);
  });

  it('applies changes one after another, so none is lost', async () => {
    await Promise.all([add('a'), add('b'), add('c')]);
    expect((await loadNodeTemplates())?.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
  });

  it('says when the browser has no room, and keeps what was there', async () => {
    await add('a');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(await add('b')).toEqual({ ok: false, reason: 'storage_failed' });
    vi.restoreAllMocks();
    expect((await loadNodeTemplates())?.map(({ id }) => id)).toEqual(['a']);
  });

  it('stops at the limit but still allows deleting', async () => {
    const full = Array.from({ length: TEMPLATE_LIMITS.templates }, (_, index) => template(`${index}`));
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, templates: full }));
    expect(await add('more')).toEqual({ ok: false, reason: 'full' });
    const removed = await changeNodeTemplates(current => current.slice(1));
    expect(removed.ok && removed.templates).toHaveLength(TEMPLATE_LIMITS.templates - 1);
  });

  it('never replaces damaged storage, and hides but keeps entries it cannot read', async () => {
    window.localStorage.setItem(KEY, '{"templates":[');
    expect(await loadNodeTemplates()).toBeNull();
    expect(await add('a')).toEqual({ ok: false, reason: 'storage_failed' });
    expect(window.localStorage.getItem(KEY)).toBe('{"templates":[');

    const future = { id: 'future', name: 'From a newer app', nodes: [{ id: 'x', kind: 'hologram' }] };
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, templates: [future, template('a')] }));
    expect((await loadNodeTemplates())?.map(({ id }) => id)).toEqual(['a']);
    await add('b');
    expect(readWeb()?.templates).toEqual([template('b'), template('a'), future]);
  });
});

describe('saved workflows on desktop', () => {
  it('uses the desktop file and not the browser storage', async () => {
    const { disk } = installDesktop();
    expect((await add('a')).ok).toBe(true);
    expect(disk.templates).toEqual([template('a')]);
    expect(readWeb()).toBeNull();
    expect((await loadNodeTemplates())?.map(({ id }) => id)).toEqual(['a']);
  });

  it('reads again and repeats the change when another window saved first', async () => {
    const { disk, bridge } = installDesktop();
    bridge.load.mockImplementationOnce(async () => {
      const before = structuredClone(disk);
      disk.templates = [template('other')];
      disk.revision += 1;
      return before;
    });
    expect((await add('mine')).ok).toBe(true);
    expect((disk.templates as WorkflowTemplate[]).map(({ id }) => id)).toEqual(['mine', 'other']);
    expect(bridge.save).toHaveBeenCalledTimes(2);
  });

  it('reports a file that cannot be read or written', async () => {
    const { bridge } = installDesktop();
    bridge.load.mockRejectedValueOnce(new Error('damaged'));
    expect(await loadNodeTemplates()).toBeNull();
    bridge.save.mockRejectedValueOnce(new Error('disk full'));
    expect(await add('a')).toEqual({ ok: false, reason: 'storage_failed' });
    expect((await add('b')).ok).toBe(true);
  });
});
