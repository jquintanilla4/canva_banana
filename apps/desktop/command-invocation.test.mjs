import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  quoteWindowsShellArg,
  resolveForgeInvocation,
  resolveNpmInvocation,
} from '../../scripts/lib/command-invocation.mjs';

describe('npm invocation', () => {
  it('runs the active npm CLI script through the current Node executable', () => {
    expect(resolveNpmInvocation(['run', 'build'], {
      env: { npm_execpath: 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js' },
      platform: 'win32',
      execPath: 'C:\\Program Files\\nodejs\\node.exe',
    })).toEqual({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      args: ['C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js', 'run', 'build'],
      options: {},
    });
  });

  it('uses plain npm on POSIX when npm did not launch the script', () => {
    expect(resolveNpmInvocation(['-w', '@canva-banana/web', 'run', 'dev'], { env: {}, platform: 'darwin', execPath: '/usr/bin/node' }))
      .toEqual({ command: 'npm', args: ['-w', '@canva-banana/web', 'run', 'dev'], options: {} });
  });

  it('ignores package managers other than npm', () => {
    expect(resolveNpmInvocation(['run', 'dev'], { env: { npm_execpath: '/opt/yarn/bin/yarn.cjs' }, platform: 'linux', execPath: '/usr/bin/node' }).command)
      .toBe('npm');
  });

  it('falls back to npm.cmd through the shell on Windows with quoted arguments', () => {
    const invocation = resolveNpmInvocation(['-w', '@canva-banana/web', 'run', 'build'], { env: {}, platform: 'win32', execPath: 'node.exe' });

    expect(invocation.command).toBe('npm.cmd');
    expect(invocation.options).toEqual({ shell: true });
    expect(invocation.args).toEqual(['-w', '@canva-banana/web', 'run', 'build'].map(quoteWindowsShellArg));
  });
});

describe('Windows shell argument quoting', () => {
  it('wraps simple arguments in escaped quotes', () => {
    expect(quoteWindowsShellArg('build')).toBe('^^^"build^^^"');
  });

  it('escapes cmd.exe metacharacters so they cannot chain commands', () => {
    const quoted = quoteWindowsShellArg('a&b|c>d');
    expect(quoted).not.toMatch(/(^|[^^])[&|>]/);
    expect(quoted).toContain('^^^&');
    expect(quoted).toContain('^^^|');
    expect(quoted).toContain('^^^>');
  });

  it('escapes embedded quotes and trailing backslashes for the child argv parser', () => {
    expect(quoteWindowsShellArg('say "hi"')).toBe('^^^"say^^^ \\^^^"hi\\^^^"^^^"');
    expect(quoteWindowsShellArg('C:\\dir\\')).toBe('^^^"C:\\dir\\\\^^^"');
  });
});

describe('electron-forge invocation', () => {
  it('runs the Forge CLI script through Node instead of the platform shim', () => {
    const invocation = resolveForgeInvocation(['package', '--help'], {
      execPath: '/usr/bin/node',
      resolveCliScriptPath: () => '/repo/node_modules/@electron-forge/cli/dist/electron-forge.js',
    });

    expect(invocation).toEqual({
      command: '/usr/bin/node',
      args: ['/repo/node_modules/@electron-forge/cli/dist/electron-forge.js', 'package', '--help'],
      options: {},
    });
  });

  it('resolves the installed Forge CLI entry point from the desktop app', () => {
    const [scriptPath] = resolveForgeInvocation([], { fromDirectory: import.meta.dirname }).args;
    expect(scriptPath).toMatch(/electron-forge\.js$/);
    expect(existsSync(scriptPath)).toBe(true);
  });
});
