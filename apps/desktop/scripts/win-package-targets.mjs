import { resolve } from 'node:path';
import { getPythonBackendExecutableName } from '../platform.mjs';
import { WINDOWS_EXECUTABLE_NAME } from '../squirrel-startup.mjs';

export const WINDOWS_PACKAGE_PLATFORM = 'win32';

export const getWindowsAppDir = (repoRoot, targetArch) => (
  resolve(repoRoot, 'out', `The Institute-${WINDOWS_PACKAGE_PLATFORM}-${targetArch}`)
);

export const getWindowsPackagedPaths = (repoRoot, targetArch) => {
  const appDir = getWindowsAppDir(repoRoot, targetArch);
  const resourcesDir = resolve(appDir, 'resources');
  return {
    appDir,
    executablePath: resolve(appDir, `${WINDOWS_EXECUTABLE_NAME}.exe`),
    appArchivePath: resolve(resourcesDir, 'app.asar'),
    rendererIndexPath: resolve(resourcesDir, 'web', 'index.html'),
    pythonBackendExecutablePath: resolve(resourcesDir, 'python-backend', getPythonBackendExecutableName(WINDOWS_PACKAGE_PLATFORM)),
  };
};
