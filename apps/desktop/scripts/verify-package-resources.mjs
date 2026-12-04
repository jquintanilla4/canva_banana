import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequiredSecureBackendResources } from './secure-backend-resources.mjs';
import { getRequiredAppIconResourcePaths } from '../app-icon-store.mjs';
import { BUILD_VARIANT_FILE_NAME, parseBuildVariantMetadata } from '../build-variant.mjs';
import { getPythonBackendExecutableName } from '../platform.mjs';
import { localeOptions } from '../../../packages/localization/index.mjs';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const desktopDir = resolve(scriptsDir, '..');

export const getRequiredPackageResources = (targetDesktopDir = desktopDir, platform = process.platform) => [
  resolve(targetDesktopDir, 'resources/web/index.html'),
  resolve(targetDesktopDir, 'resources/python-backend', getPythonBackendExecutableName(platform)),
  ...getRequiredSecureBackendResources(resolve(targetDesktopDir, 'generated/secure-backend')),
  resolve(targetDesktopDir, 'generated', BUILD_VARIANT_FILE_NAME),
  resolve(targetDesktopDir, 'generated/localization/index.mjs'),
  ...localeOptions.map(({ id }) => resolve(targetDesktopDir, 'generated/localization', `${id}.json`)),
  ...getRequiredAppIconResourcePaths(targetDesktopDir),
];

export const findMissingPackageResources = (targetDesktopDir = desktopDir) => (
  getRequiredPackageResources(targetDesktopDir).filter(resourcePath => !existsSync(resourcePath))
); // Report every missing artifact at once.

export const verifyPackageResources = (targetDesktopDir = desktopDir) => {
  const missingResources = findMissingPackageResources(targetDesktopDir);
  if (missingResources.length > 0) {
    throw new Error(`Desktop package resources are missing:\n${missingResources.map(resourcePath => `- ${resourcePath}`).join('\n')}`);
  }
  const metadataPath = resolve(targetDesktopDir, 'generated', BUILD_VARIANT_FILE_NAME);
  try {
    parseBuildVariantMetadata(JSON.parse(readFileSync(metadataPath, 'utf8')));
  } catch (error) {
    throw new Error(`Desktop build metadata is invalid: ${error instanceof Error ? error.message : String(error)}`);
  }
};

if (process.argv[1] && resolve(process.argv[1]) === currentFilePath) {
  try {
    verifyPackageResources();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
