import { homedir } from 'node:os';
import { dirname, join, posix, win32 } from 'node:path';
import { isWindows } from './platform.mjs';

const configuredPath = (value) => typeof value === 'string' ? value.trim() : '';

const getHomePathPrefixes = (platform) => (isWindows(platform) ? ['~/', '~\\'] : ['~/']);

const getPathModule = (platform) => (isWindows(platform) ? win32 : posix);

export const expandHomePath = (value, { platform = process.platform, homeDir = homedir() } = {}) => {
  if (value === '~') {
    return homeDir;
  }
  const prefix = getHomePathPrefixes(platform).find(candidate => value.startsWith(candidate));
  return prefix ? getPathModule(platform).join(homeDir, value.slice(prefix.length)) : value;
};

export const buildPythonBackendEnv = ({ env, userDataDir, desktopAuthToken, host, port, platform = process.platform }) => {
  const expandHome = (value) => expandHomePath(value, { platform });
  const legacyWorkDir = configuredPath(env.JIMENG_WORK_DIR);
  const canvasRootDir = configuredPath(env.JIMENG_CANVAS_ROOT_DIR)
    || (legacyWorkDir ? join(dirname(expandHome(legacyWorkDir)), '.jimeng-canvas') : join(userDataDir, '.jimeng-canvas'));
  return {
    ...env,
    CANVA_BANANA_ENV_DIR: userDataDir,
    CANVA_BANANA_DESKTOP_AUTH_TOKEN: desktopAuthToken,
    CANVA_BANANA_PYTHON_HOST: host,
    CANVA_BANANA_PYTHON_PORT: String(port),
    JIMENG_WORK_DIR: legacyWorkDir || join(userDataDir, 'jimeng-work'),
    JIMENG_CANVAS_ROOT_DIR: canvasRootDir,
    JIMENG_CANVAS_WORK_DIR: configuredPath(env.JIMENG_CANVAS_WORK_DIR) || canvasRootDir,
    DREAMINA_CANVAS_STATE_DIR: configuredPath(env.DREAMINA_CANVAS_STATE_DIR) || join(expandHome(canvasRootDir), 'state'),
  };
};
