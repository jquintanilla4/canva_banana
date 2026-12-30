import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { replaceFile } from './replace-file.mjs';

export const NODE_TEMPLATE_LIMITS = Object.freeze({
  templates: 100,
  templateBytes: 256 * 1024,
  fileBytes: 100 * 256 * 1024 + 64 * 1024,
  idChars: 100,
});

const FILE_VERSION = 1;

const isStorableTemplate = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (typeof value.id !== 'string' || !value.id || value.id.length > NODE_TEMPLATE_LIMITS.idChars) return false;
  return Buffer.byteLength(JSON.stringify(value), 'utf8') <= NODE_TEMPLATE_LIMITS.templateBytes;
};

const serializeTemplates = templates => {
  if (!Array.isArray(templates) || templates.length > NODE_TEMPLATE_LIMITS.templates || !templates.every(isStorableTemplate)) {
    throw new Error('These workflows cannot be saved.');
  }
  return JSON.stringify({ version: FILE_VERSION, templates });
};

const parseTemplates = text => {
  try {
    const templates = JSON.parse(text)?.templates;
    return Array.isArray(templates) ? templates : null;
  } catch {
    return null;
  }
};

const readTemplates = async path => {
  try {
    const { size } = await stat(path);
    return size > NODE_TEMPLATE_LIMITS.fileBytes ? null : parseTemplates(await readFile(path, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
};

const setAsideFile = async path => {
  const { dir, name, ext } = parse(path);
  const fileName = `${name}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`;
  await rename(path, join(dir, fileName));
  return fileName;
};

const loadTemplates = async path => {
  const templates = await readTemplates(path);
  if (!templates) return { templates: [], setAside: await setAsideFile(path) };
  return { templates: templates.filter(isStorableTemplate).slice(0, NODE_TEMPLATE_LIMITS.templates) };
};

export const createNodeTemplateStore = ({ getStorePath }) => {
  let queue = Promise.resolve();
  let revision = 0;

  const enqueue = operation => {
    const run = queue.then(operation);
    queue = run.catch(() => {});
    return run;
  };

  const load = () => enqueue(async () => ({ ...await loadTemplates(getStorePath()), revision }));

  const save = payload => enqueue(async () => {
    if (payload?.revision !== revision) return { saved: false, revision };
    const contents = serializeTemplates(payload.templates);
    const storePath = getStorePath();
    await mkdir(dirname(storePath), { recursive: true });
    const tempPath = `${storePath}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      await writeFile(tempPath, contents, { encoding: 'utf8', mode: 0o600 });
      await replaceFile(tempPath, storePath);
      await chmod(storePath, 0o600);
    } catch (error) {
      await rm(tempPath, { force: true });
      throw error;
    }
    revision += 1;
    return { saved: true, revision };
  });

  return { load, save };
};
