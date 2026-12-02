import { spawn } from 'node:child_process';
import { win32 } from 'node:path';
import { isWindows } from './platform.mjs';

export const SQUIRREL_APP_NAME = 'TheInstitute';
export const WINDOWS_EXECUTABLE_NAME = 'TheInstitute';
export const WINDOWS_APP_USER_MODEL_ID = `com.squirrel.${SQUIRREL_APP_NAME}.${WINDOWS_EXECUTABLE_NAME}`;

const SHORTCUT_FLAGS_BY_EVENT = new Map([
  ['--squirrel-install', '--createShortcut'],
  ['--squirrel-updated', '--createShortcut'],
  ['--squirrel-uninstall', '--removeShortcut'],
]);
const QUIT_ONLY_EVENTS = new Set(['--squirrel-obsolete']);

export const getSquirrelStartupAction = ({ argv, platform, execPath }) => {
  if (!isWindows(platform)) {
    return null;
  }
  const event = argv[1];
  const shortcutFlag = SHORTCUT_FLAGS_BY_EVENT.get(event);
  if (shortcutFlag) {
    return {
      kind: 'run-update',
      updateExecutablePath: win32.resolve(win32.dirname(execPath), '..', 'Update.exe'),
      args: [`${shortcutFlag}=${win32.basename(execPath)}`],
    };
  }
  return QUIT_ONLY_EVENTS.has(event) ? { kind: 'quit' } : null;
};

export const handleSquirrelStartupEvent = ({
  app,
  argv = process.argv,
  platform = process.platform,
  execPath = process.execPath,
  spawnImpl = spawn,
}) => {
  const action = getSquirrelStartupAction({ argv, platform, execPath });
  if (!action) {
    return false;
  }
  let quitRequested = false;
  const quitOnce = () => {
    if (!quitRequested) {
      quitRequested = true;
      app.quit();
    }
  };
  if (action.kind === 'quit') {
    quitOnce();
    return true;
  }
  try {
    const updater = spawnImpl(action.updateExecutablePath, action.args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    updater.once('close', quitOnce);
    updater.once('error', quitOnce);
  } catch {
    quitOnce();
  }
  return true;
};
