import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getWindowsPackagedPaths } from './scripts/win-package-targets.mjs';

describe('Windows package targets', () => {
  it('locates the packaged executable and bundled resources in Forge output', () => {
    const appDir = resolve('/repo', 'out', 'The Institute-win32-x64');

    expect(getWindowsPackagedPaths('/repo', 'x64')).toEqual({
      appDir,
      executablePath: resolve(appDir, 'TheInstitute.exe'),
      appArchivePath: resolve(appDir, 'resources', 'app.asar'),
      rendererIndexPath: resolve(appDir, 'resources', 'web', 'index.html'),
      pythonBackendExecutablePath: resolve(appDir, 'resources', 'python-backend', 'canva-banana-python-backend.exe'),
    });
  });
});
