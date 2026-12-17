import { randomBytes, randomUUID } from 'node:crypto';
import { chmod, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse, posix, win32 } from 'node:path';
import { isWindows, sanitizeWindowsFileName } from './platform.mjs';
import { replaceFile } from './replace-file.mjs';

export const MAX_AUTO_DOWNLOAD_FOLDERS = 200;

const FILE_VERSION = 1;
const MAX_NAME_ATTEMPTS = 10_000;
const MAX_FILE_NAME_BYTES = 255;
const SUFFIX_BYTES = 16;
const MEDIA_EXTENSIONS = new Set([
  '.aac', '.aif', '.aiff', '.avif', '.bmp', '.flac', '.gif', '.heic', '.heif', '.jpeg', '.jpg', '.m4a', '.m4v', '.mkv', '.mov', '.mp3', '.mp4',
  '.oga', '.ogg', '.opus', '.png', '.svg', '.tif', '.tiff', '.wav', '.webm', '.webp', '.wmv', '.avi',
]);

const isFolderEntry = entry => Boolean(entry) && typeof entry.id === 'string' && entry.id.length > 0 && typeof entry.path === 'string' && isAbsolute(entry.path);

const nameFolder = path => basename(path) || path;

const isDirectory = path => stat(path).then(entry => entry.isDirectory(), () => false);

const readFolders = async storePath => {
  let text;
  try {
    text = await readFile(storePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  try {
    const folders = JSON.parse(text)?.folders;
    if (Array.isArray(folders)) return folders.filter(isFolderEntry);
  } catch {
    await rename(storePath, `${storePath}.damaged`);
  }
  return [];
};

const writeFolders = async (storePath, folders) => {
  await mkdir(dirname(storePath), { recursive: true });
  const tempPath = `${storePath}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(tempPath, JSON.stringify({ version: FILE_VERSION, folders }), { encoding: 'utf8', mode: 0o600 });
    await replaceFile(tempPath, storePath);
    await chmod(storePath, 0o600);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
};

const trimToBytes = (text, limit) => {
  let trimmed = text;
  while (Buffer.byteLength(trimmed, 'utf8') > limit) trimmed = [...trimmed].slice(0, -1).join('');
  return trimmed;
};

export const cleanAutoDownloadFileName = (value, platform = process.platform) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const isLeafName = text && text === posix.basename(text) && text === win32.basename(text) && !/\p{Cc}/u.test(text) && !text.startsWith('.');
  if (!isLeafName) throw new Error('Auto download file name is invalid.');
  const name = isWindows(platform) ? sanitizeWindowsFileName(text) : text;
  const { name: stem, ext } = parse(name ?? '');
  if (!stem || !MEDIA_EXTENSIONS.has(ext.toLowerCase())) throw new Error('Auto download only saves images, videos and audio.');
  return `${trimToBytes(stem, MAX_FILE_NAME_BYTES - SUFFIX_BYTES - Buffer.byteLength(ext, 'utf8'))}${ext}`;
};

export const claimFreeFile = async targetPath => {
  const { dir, name, ext } = parse(targetPath);
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt += 1) {
    const path = join(dir, attempt === 1 ? `${name}${ext}` : `${name} (${attempt})${ext}`);
    try {
      await (await open(path, 'wx')).close();
      return path;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('There are too many files with this name in the folder.');
};

export const createAutoDownloadFolders = ({ getStorePath, pickFolder }) => {
  let queue = Promise.resolve();

  const enqueue = operation => {
    const run = queue.then(operation);
    queue = run.catch(() => {});
    return run;
  };

  const choose = async () => {
    const path = await pickFolder();
    if (!path) return { status: 'cancelled' };
    return enqueue(async () => {
      const folders = await readFolders(getStorePath());
      const folder = folders.find(entry => entry.path === path) ?? { id: randomUUID(), path };
      await writeFolders(getStorePath(), [...folders.filter(entry => entry !== folder), folder].slice(-MAX_AUTO_DOWNLOAD_FOLDERS));
      return { status: 'chosen', folder: { id: folder.id, name: nameFolder(path) } };
    });
  };

  const find = async id => (await enqueue(() => readFolders(getStorePath()))).find(entry => entry.id === id);

  const locate = async id => {
    const folder = await find(id);
    if (!folder) return { status: 'unknown' };
    return await isDirectory(folder.path) ? { status: 'ready', path: folder.path } : { status: 'missing' };
  };

  const check = async id => ({ status: (await locate(id)).status });

  return { choose, check, locate };
};
