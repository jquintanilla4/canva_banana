import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveNpmInvocation } from '../../scripts/lib/command-invocation.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('mac package script forwarding', () => {
  it.each([
    ['package:mac', 'package'],
    ['make:mac', 'make'],
  ])('forwards --help through %s to the desktop wrapper', (scriptName, mode) => {
    const invocation = resolveNpmInvocation(['run', scriptName, '--', '--help']);
    const result = spawnSync(invocation.command, invocation.args, {
      cwd: repoRoot,
      encoding: 'utf8',
      ...invocation.options,
    });

    const output = `${result.stdout}\n${result.stderr}`;

    expect(result.status, output).toBe(0);
    expect(output).toContain(`node scripts/package-mac-app.mjs ${mode} --help`);
    expect(output).toContain(`Usage: electron-forge-${mode}`);
    expect(output).not.toContain('Run arbitrary package scripts');
  });
});
