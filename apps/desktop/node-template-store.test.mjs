import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeTemplateStore, NODE_TEMPLATE_LIMITS } from './node-template-store.mjs';

let folders = [];

const template = (id, extra = {}) => ({ id, name: `Workflow ${id}`, createdAt: 1, nodes: [{ id: 'n1', kind: 'text', text: 'hello' }], edges: [], positions: { n1: { x: 0, y: 0 } }, groups: [], ...extra });

const createStore = async () => {
  const folder = await mkdtemp(join(tmpdir(), 'canva-banana-templates-'));
  folders.push(folder);
  const path = join(folder, 'node-templates.json');
  return { folder, path, store: createNodeTemplateStore({ getStorePath: () => path }) };
};

afterEach(async () => {
  await Promise.all(folders.map(folder => rm(folder, { recursive: true, force: true })));
  folders = [];
});

describe('node template store', () => {
  it('starts empty and keeps workflows after a restart', async () => {
    const { path, store } = await createStore();
    expect(await store.load()).toEqual({ templates: [], revision: 0 });
    expect(await store.save({ revision: 0, templates: [template('a')] })).toEqual({ saved: true, revision: 1 });

    const restarted = createNodeTemplateStore({ getStorePath: () => path });
    expect(await restarted.load()).toEqual({ templates: [template('a')], revision: 0 });
  });

  it('refuses a save made from an older list, so two windows cannot overwrite each other', async () => {
    const { store } = await createStore();
    const [first, second] = await Promise.all([
      store.save({ revision: 0, templates: [template('a')] }),
      store.save({ revision: 0, templates: [template('b')] }),
    ]);
    expect(first.saved).toBe(true);
    expect(second).toEqual({ saved: false, revision: 1 });
    expect((await store.load()).templates.map(({ id }) => id)).toEqual(['a']);
  });

  it.skipIf(process.platform === 'win32')('keeps the file private and leaves no temporary files', async () => {
    const { folder, path, store } = await createStore();
    await store.save({ revision: 0, templates: [template('a')] });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(folder)).toEqual(['node-templates.json']);
  });

  it.each([
    ['too many workflows', Array.from({ length: NODE_TEMPLATE_LIMITS.templates + 1 }, (_, index) => template(`${index}`))],
    ['a workflow that is too large', [template('big', { name: 'x'.repeat(NODE_TEMPLATE_LIMITS.templateBytes) })]],
    ['a workflow without an id', [{ name: 'No id' }]],
    ['something that is not a list', { a: 1 }],
  ])('refuses %s and keeps what was saved', async (_label, templates) => {
    const { store } = await createStore();
    await store.save({ revision: 0, templates: [template('kept')] });
    await expect(store.save({ revision: 1, templates })).rejects.toThrow('cannot be saved');
    expect(await store.load()).toEqual({ templates: [template('kept')], revision: 1 });
  });

  it.each([
    ['text that is not JSON', '{"templates": ['],
    ['a file without a list', '{"version":1}'],
    ['an empty value', 'null'],
    ['a file that is too large', ' '.repeat(NODE_TEMPLATE_LIMITS.fileBytes + 1)],
  ])('sets %s aside, says so once, and goes on with an empty list', async (_label, contents) => {
    const { folder, path, store } = await createStore();
    await writeFile(path, contents);
    const { setAside, ...loaded } = await store.load();
    expect(loaded).toEqual({ templates: [], revision: 0 });
    expect(setAside).toMatch(/^node-templates\.damaged-\d{4}-\d{2}-\d{2}T[\d-]+Z\.json$/);
    expect(await readFile(join(folder, setAside), 'utf8')).toBe(contents);
    expect(await store.load()).toEqual({ templates: [], revision: 0 });
    expect(await store.save({ revision: 0, templates: [template('new')] })).toEqual({ saved: true, revision: 1 });
    expect((await readdir(folder)).sort()).toEqual([setAside, 'node-templates.json'].sort());
  });

  it('leaves the file alone when it cannot be read', async () => {
    const { folder, path, store } = await createStore();
    await mkdir(path);
    await expect(store.load()).rejects.toMatchObject({ code: 'EISDIR' });
    expect(await readdir(folder)).toEqual(['node-templates.json']);
  });
});
