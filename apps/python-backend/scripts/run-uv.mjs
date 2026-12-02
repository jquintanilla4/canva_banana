import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const forwardedSignals = ['SIGTERM', 'SIGHUP', 'SIGBREAK'];

const ignoreTerminalInterrupt = () => {};

export const runUv = (args, extraEnv = {}) => {
  const child = spawn('uv', args, {
    cwd: packageDir,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
  });

  const forwardSignal = signal => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  };

  process.on('SIGINT', ignoreTerminalInterrupt);
  for (const signal of forwardedSignals) {
    process.on(signal, forwardSignal);
  }

  const stopListening = () => {
    process.off('SIGINT', ignoreTerminalInterrupt);
    for (const signal of forwardedSignals) {
      process.off(signal, forwardSignal);
    }
  };

  child.on('error', error => {
    stopListening();
    console.error(`[python-backend] failed to run uv: ${error.message}`);
    process.exit(1);
  });

  child.on('exit', (code, signal) => {
    stopListening();
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
};
