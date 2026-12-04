import { spawn } from 'node:child_process';
import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageSecureBackend } from './secure-backend-resources.mjs';
import { APP_ICON_RESOURCE_DIR_NAME, getAppIconResourceSpecs } from '../app-icon-store.mjs';
import {
  BUILD_VARIANT_FILE_NAME,
  parseBuildVariantMetadata,
  writeBuildVariantMetadata,
} from '../build-variant.mjs';
import { getPythonBackendExecutableName, PYTHON_BACKEND_EXECUTABLE_BASENAME } from '../platform.mjs';
import { resolveNpmInvocation } from '../../../scripts/lib/command-invocation.mjs';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const desktopDir = resolve(scriptsDir, '..');
const repoRoot = resolve(desktopDir, '../..');
const webDistDir = resolve(repoRoot, 'apps/web/dist');
const pythonDistDir = resolve(repoRoot, 'apps/python-backend/dist', PYTHON_BACKEND_EXECUTABLE_BASENAME);
const webResourceDir = resolve(desktopDir, 'resources/web');
const pythonResourceDir = resolve(desktopDir, 'resources/python-backend');
const appIconResourceDir = resolve(desktopDir, 'resources', APP_ICON_RESOURCE_DIR_NAME);
const generatedSecureBackendDir = resolve(desktopDir, 'generated/secure-backend');
const generatedBuildVariantPath = resolve(desktopDir, 'generated', BUILD_VARIANT_FILE_NAME);
const generatedLocalizationDir = resolve(desktopDir, 'generated/localization');

const runNpm = (label, args, extraEnv = {}) => new Promise((resolveRun, rejectRun) => {
  const invocation = resolveNpmInvocation(args);
  const child = spawn(invocation.command, invocation.args, {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
    ...invocation.options,
  });
  child.on('error', rejectRun);
  child.on('exit', code => {
    if (code === 0) {
      resolveRun();
      return;
    }
    rejectRun(new Error(`${label} exited with code ${code ?? 'unknown'}`));
  });
});

const resetDir = async (dir) => {
  await rm(dir, { recursive: true, force: true }); // Remove stale files before staging resources.
  await mkdir(dir, { recursive: true }); // Recreate the resource root for recursive copies.
};

export const preparePackage = async ({ buildMetadata }) => {
  const metadata = parseBuildVariantMetadata(buildMetadata);
  await runNpm('web build', ['-w', '@canva-banana/web', 'run', 'build'], { CANVA_BANANA_DESKTOP_PACKAGE: '1' });
  await runNpm('python backend build', ['-w', '@canva-banana/python-backend', 'run', 'build:packaged-backend']);

  if (!existsSync(resolve(webDistDir, 'index.html'))) {
    throw new Error('Web build did not produce apps/web/dist/index.html');
  }
  if (!existsSync(resolve(pythonDistDir, getPythonBackendExecutableName()))) {
    throw new Error('PyInstaller did not produce the packaged Python backend executable');
  }

  await resetDir(webResourceDir);
  await resetDir(pythonResourceDir);
  await resetDir(appIconResourceDir);
  await resetDir(generatedSecureBackendDir);
  await resetDir(generatedLocalizationDir);
  await cp(webDistDir, webResourceDir, { recursive: true });
  await cp(resolve(repoRoot, 'packages/localization'), generatedLocalizationDir, { recursive: true });
  await cp(pythonDistDir, pythonResourceDir, { recursive: true });
  await stageSecureBackend(generatedSecureBackendDir);
  await writeBuildVariantMetadata(generatedBuildVariantPath, metadata);
  for (const spec of getAppIconResourceSpecs(desktopDir)) {
    await cp(spec.sourcePath, resolve(appIconResourceDir, spec.resourceFileName)); // Keep packaged icon names stable for the registry.
  }
};
