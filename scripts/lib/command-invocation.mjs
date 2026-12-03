import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const NPM_CLI_SCRIPT_PATTERN = /npm-cli\.c?js$/;
const WINDOWS_SHELL_META_CHARACTERS = /([()\][%!^"`<>&|;, *?])/g;

const escapeWindowsShellMetaCharacters = (value) => value.replace(WINDOWS_SHELL_META_CHARACTERS, '^$1');

const quoteForWindowsCommandLine = (value) => {
  const withEscapedQuotes = value.replace(/(\\*)"/g, '$1$1\\"');
  const withEscapedTrailingBackslashes = withEscapedQuotes.replace(/(\\+)$/, '$1$1');
  return `"${withEscapedTrailingBackslashes}"`;
};

export const quoteWindowsShellArg = (value) => (
  escapeWindowsShellMetaCharacters(escapeWindowsShellMetaCharacters(quoteForWindowsCommandLine(String(value))))
);

export const resolveNpmInvocation = (args, {
  env = process.env,
  platform = process.platform,
  execPath = process.execPath,
} = {}) => {
  const npmExecPath = env.npm_execpath;
  if (typeof npmExecPath === 'string' && NPM_CLI_SCRIPT_PATTERN.test(npmExecPath)) {
    return { command: execPath, args: [npmExecPath, ...args], options: {} };
  }
  if (platform === 'win32') {
    return { command: 'npm.cmd', args: args.map(quoteWindowsShellArg), options: { shell: true } };
  }
  return { command: 'npm', args: [...args], options: {} };
};

const resolveForgeCliScriptPath = (fromDirectory) => {
  const requireFromDirectory = createRequire(join(fromDirectory, 'package.json'));
  const packageJsonPath = requireFromDirectory.resolve('@electron-forge/cli/package.json');
  const { bin } = requireFromDirectory(packageJsonPath);
  const binPath = typeof bin === 'string' ? bin : bin?.['electron-forge'];
  if (typeof binPath !== 'string') {
    throw new Error('Could not resolve the electron-forge CLI entry point.');
  }
  return join(dirname(packageJsonPath), binPath);
};

export const resolveForgeInvocation = (args, {
  fromDirectory = process.cwd(),
  execPath = process.execPath,
  resolveCliScriptPath = resolveForgeCliScriptPath,
} = {}) => ({
  command: execPath,
  args: [resolveCliScriptPath(fromDirectory), ...args],
  options: {},
});
