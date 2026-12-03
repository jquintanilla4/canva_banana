import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { allOfficialArchsForPlatformAndVersion } from '@electron/packager';

const require = createRequire(import.meta.url);
const { version: defaultElectronVersion } = require('electron/package.json'); // Keeps all-arch resolution aligned with Forge.

export const getFlagValue = (args, names) => { // Reads --flag value and --flag=value forms.
  let found = false;
  let match;

  for (const [index, arg] of args.entries()) {
    const [name, inlineValue] = arg.split('=', 2);

    if (!names.includes(name)) {
      continue;
    }

    if (found) {
      throw new Error(`Target flag ${names.join('/')} may only be specified once.`);
    }

    found = true;
    match = inlineValue ?? args[index + 1];
  }

  return match;
};

export const resolveConcreteTargetArchs = (targetArch, targetPlatform, electronVersion = defaultElectronVersion) => { // Converts Forge arch input to output folders.
  if (targetArch === 'all') {
    return allOfficialArchsForPlatformAndVersion(targetPlatform, electronVersion) ?? ['x64'];
  }

  const archs = targetArch
    .split(',')
    .map(arch => arch.trim())
    .filter(Boolean);

  if (archs.length === 0) {
    throw new Error('Target architecture is empty.');
  }

  return archs;
};

export const assertSingleConcreteArch = (targetArch) => { // Keeps direct verifier calls scoped to one app.
  if (targetArch === 'all' || targetArch.includes(',')) {
    throw new Error(`Package verification requires one concrete architecture, got "${targetArch}".`);
  }
};

const PYTHON_BACKEND_TARGET_PLATFORM_LABELS = Object.freeze({ darwin: 'macOS', win32: 'Windows' });

export const assertPackagedPythonBackendTargetArch = (targetArch, targetPlatform, hostArch, hostPlatform = process.platform) => {
  const platformLabel = PYTHON_BACKEND_TARGET_PLATFORM_LABELS[targetPlatform];
  if (!platformLabel) {
    return;
  }
  if (hostPlatform !== targetPlatform) {
    throw new Error(`${platformLabel} packaging must run on a ${platformLabel} host because PyInstaller cannot cross-compile the Python backend (host is "${hostPlatform}").`);
  }
  const concreteArchs = resolveConcreteTargetArchs(targetArch, targetPlatform);
  if (concreteArchs.length !== 1 || concreteArchs[0] === 'universal') {
    throw new Error(`${platformLabel} packaging with the Python backend requires one concrete architecture matching the host.`);
  }
  if (concreteArchs[0] !== hostArch) {
    throw new Error(`${platformLabel} packaging target "${concreteArchs[0]}" does not match host Python backend architecture "${hostArch}".`);
  }
};

export const getMacAppPath = (repoRoot, targetPlatform, targetArch) => (
  resolve(repoRoot, `out/The Institute-${targetPlatform}-${targetArch}/The Institute.app`)
);

export const expectedFileArchitectureForTarget = (targetArch) => { // Maps Forge arch names to file(1) output text.
  if (targetArch === 'x64') {
    return 'x86_64';
  }

  return targetArch;
};
