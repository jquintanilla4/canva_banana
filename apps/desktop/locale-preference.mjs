import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { replaceFile } from './replace-file.mjs';

export const readLocalePreference = async (path, normalizeLocale) => {
  try {
    const preference = JSON.parse(await readFile(path, 'utf8'));
    return normalizeLocale(preference?.locale);
  } catch {
    return normalizeLocale(undefined);
  }
};

export const writeLocalePreference = async (path, locale) => {
  const directory = dirname(path);
  const temporaryPath = join(directory, `.locale.${randomBytes(6).toString('hex')}.tmp`);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporaryPath, `${JSON.stringify({ locale })}\n`);
    await replaceFile(temporaryPath, path);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => {});
    throw error;
  }
};
