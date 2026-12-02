import { spawn } from 'node:child_process';
import { win32 } from 'node:path';
import { isWindows } from './platform.mjs';

export const getTaskkillPath = (env = process.env) => (
  env.SystemRoot ? win32.join(env.SystemRoot, 'System32', 'taskkill.exe') : 'taskkill.exe'
);

const hasExited = (child) => child.exitCode !== null || child.signalCode !== null;

const killDirectChild = (child) => {
  if (!hasExited(child)) {
    child.kill();
  }
};

export const terminateProcessTree = (child, {
  platform = process.platform,
  env = process.env,
  spawnImpl = spawn,
} = {}) => {
  if (!isWindows(platform)) {
    child.kill('SIGTERM');
    return;
  }
  if (!Number.isInteger(child.pid) || hasExited(child)) {
    killDirectChild(child);
    return;
  }
  try {
    const taskkill = spawnImpl(getTaskkillPath(env), ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    taskkill.once('error', () => killDirectChild(child));
    taskkill.once('exit', code => {
      if (code !== 0) {
        killDirectChild(child);
      }
    });
  } catch {
    killDirectChild(child);
  }
};
