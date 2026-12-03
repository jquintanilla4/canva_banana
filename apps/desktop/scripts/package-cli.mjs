import { spawnSync } from 'node:child_process';
import { resolveForgeInvocation, resolveNpmInvocation } from '../../../scripts/lib/command-invocation.mjs';

const PACKAGE_FLAG_NAMES = new Set(['--arch', '-a', '--platform', '-p']);

export const hasFlag = (args, names) => args.some(arg => names.includes(arg.split('=', 1)[0]));

export const collectPackageArgs = (args) => {
  const packageArgs = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const [name] = arg.split('=', 1);

    if (!PACKAGE_FLAG_NAMES.has(name)) {
      continue;
    }

    packageArgs.push(arg);

    if (!arg.includes('=') && args[index + 1] && !args[index + 1].startsWith('-')) {
      packageArgs.push(args[index + 1]);
      index += 1;
    }
  }

  return packageArgs;
};

export const withTargetArgs = (args, targetArch, targetPlatform) => {
  const targetArgs = [...args];

  if (!hasFlag(targetArgs, ['--arch', '-a'])) {
    targetArgs.push('--arch', targetArch);
  }

  if (!hasFlag(targetArgs, ['--platform', '-p'])) {
    targetArgs.push('--platform', targetPlatform);
  }

  return targetArgs;
};

export const runInvocation = (label, invocation, { cwd, env = {} }) => {
  const result = spawnSync(invocation.command, invocation.args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    ...invocation.options,
  });

  if (result.error) {
    throw new Error(`${label} failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} exited with code ${result.status ?? 'unknown'}`);
  }
};

export const createPackageStepRunner = (desktopDir) => ({
  npm: (label, args, env) => runInvocation(label, resolveNpmInvocation(args), { cwd: desktopDir, env }),
  forge: (label, args, env) => runInvocation(label, resolveForgeInvocation(args, { fromDirectory: desktopDir }), { cwd: desktopDir, env }),
  node: (label, args, env) => runInvocation(label, { command: process.execPath, args, options: {} }, { cwd: desktopDir, env }),
});
