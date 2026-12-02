import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { arch as getHostArch, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { assertSingleConcreteArch, getFlagValue } from './mac-package-targets.mjs';
import { WINDOWS_PACKAGE_PLATFORM, getWindowsPackagedPaths } from './win-package-targets.mjs';
import { terminateProcessTree } from '../process-tree.mjs';

const BACKEND_HEALTH_TIMEOUT_MS = 45_000;
const BACKEND_HEALTH_POLL_MS = 350;

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptsDir, '../../..');
const cliArgs = process.argv.slice(2);
const targetArch = getFlagValue(cliArgs, ['--arch', '-a']) ?? process.env.npm_config_arch ?? getHostArch();
const targetPlatform = getFlagValue(cliArgs, ['--platform', '-p']) ?? process.env.npm_config_platform ?? process.platform;

const getAvailablePort = () => new Promise((resolvePort, rejectPort) => {
  const server = createServer();
  server.unref();
  server.on('error', rejectPort);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    server.close(() => {
      if (address && typeof address === 'object') {
        resolvePort(address.port);
        return;
      }
      rejectPort(new Error('Could not resolve an available local port'));
    });
  });
});

const assertPackagedFilesExist = (paths) => {
  const missing = Object.entries(paths)
    .filter(([, path]) => !existsSync(path))
    .map(([name, path]) => `- ${name}: ${path}`);
  if (missing.length > 0) {
    throw new Error(`Packaged Windows app is incomplete:\n${missing.join('\n')}`);
  }
};

const runElectronLoaderCheck = (executablePath) => {
  const result = spawnSync(executablePath, ['-e', ''], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Electron loader check failed:\n${result.error?.message ?? (result.stderr || result.stdout)}`);
  }
};

const waitForBackendHealth = async (healthUrl, child) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < BACKEND_HEALTH_TIMEOUT_MS) {
    if (child.exitCode !== null) {
      throw new Error(`Packaged Python backend exited early with code ${child.exitCode}`);
    }
    const healthy = await fetch(healthUrl).then(response => response.ok, () => false);
    if (healthy) {
      return;
    }
    await delay(BACKEND_HEALTH_POLL_MS);
  }
  throw new Error(`Packaged Python backend did not become healthy at ${healthUrl}`);
};

const waitForExit = (child) => new Promise(resolveExit => {
  if (child.exitCode !== null || child.signalCode !== null) {
    resolveExit();
    return;
  }
  child.once('exit', () => resolveExit());
  setTimeout(resolveExit, 5000).unref();
});

const smokeTestPythonBackend = async (pythonBackendExecutablePath) => {
  const workDir = await mkdtemp(join(tmpdir(), 'canva-banana-win-verify-'));
  const port = await getAvailablePort();
  const child = spawn(pythonBackendExecutablePath, [], {
    cwd: workDir,
    env: {
      ...process.env,
      CANVA_BANANA_ENV_DIR: workDir,
      CANVA_BANANA_PYTHON_HOST: '127.0.0.1',
      CANVA_BANANA_PYTHON_PORT: String(port),
      JIMENG_WORK_DIR: join(workDir, 'jimeng-work'),
      JIMENG_CANVAS_ROOT_DIR: join(workDir, '.jimeng-canvas'),
    },
    stdio: 'inherit',
    windowsHide: true,
  });
  try {
    await waitForBackendHealth(`http://127.0.0.1:${port}/health`, child);
  } finally {
    terminateProcessTree(child);
    await waitForExit(child);
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
};

if (process.platform !== WINDOWS_PACKAGE_PLATFORM || targetPlatform !== WINDOWS_PACKAGE_PLATFORM) {
  console.log('Skipping Windows app verification for non-Windows host or target.');
  process.exit(0);
}

assertSingleConcreteArch(targetArch);
const paths = getWindowsPackagedPaths(repoRoot, targetArch);
assertPackagedFilesExist(paths);
runElectronLoaderCheck(paths.executablePath);
await smokeTestPythonBackend(paths.pythonBackendExecutablePath);
console.log(`Verified ${paths.appDir}`);
