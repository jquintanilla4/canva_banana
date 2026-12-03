import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  WINDOWS_APP_USER_MODEL_ID,
  getSquirrelStartupAction,
  handleSquirrelStartupEvent,
} from './squirrel-startup.mjs';

const execPath = 'C:\\Users\\me\\AppData\\Local\\TheInstitute\\app-0.3.0\\TheInstitute.exe';
const updateExecutablePath = 'C:\\Users\\me\\AppData\\Local\\TheInstitute\\Update.exe';

describe('Squirrel startup events', () => {
  it.each([
    ['--squirrel-install', '--createShortcut=TheInstitute.exe'],
    ['--squirrel-updated', '--createShortcut=TheInstitute.exe'],
    ['--squirrel-uninstall', '--removeShortcut=TheInstitute.exe'],
  ])('runs Update.exe for %s', (event, expectedArg) => {
    expect(getSquirrelStartupAction({ argv: [execPath, event], platform: 'win32', execPath })).toEqual({
      kind: 'run-update',
      updateExecutablePath,
      args: [expectedArg],
    });
  });

  it('quits immediately for obsolete versions', () => {
    expect(getSquirrelStartupAction({ argv: [execPath, '--squirrel-obsolete'], platform: 'win32', execPath }))
      .toEqual({ kind: 'quit' });
  });

  it('ignores normal launches and non-Windows platforms', () => {
    expect(getSquirrelStartupAction({ argv: [execPath], platform: 'win32', execPath })).toBeNull();
    expect(getSquirrelStartupAction({ argv: [execPath, '--squirrel-install'], platform: 'darwin', execPath })).toBeNull();
  });

  it('quits once after Update.exe finishes creating shortcuts', () => {
    const app = { quit: vi.fn() };
    const updater = new EventEmitter();
    const spawnImpl = vi.fn(() => updater);

    const handled = handleSquirrelStartupEvent({ app, argv: [execPath, '--squirrel-install'], platform: 'win32', execPath, spawnImpl });

    expect(handled).toBe(true);
    expect(spawnImpl).toHaveBeenCalledWith(updateExecutablePath, ['--createShortcut=TheInstitute.exe'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    expect(app.quit).not.toHaveBeenCalled();
    updater.emit('close', 0);
    updater.emit('error', new Error('late'));
    expect(app.quit).toHaveBeenCalledTimes(1);
  });

  it('does nothing for regular launches', () => {
    const app = { quit: vi.fn() };
    const spawnImpl = vi.fn();

    expect(handleSquirrelStartupEvent({ app, argv: [execPath], platform: 'win32', execPath, spawnImpl })).toBe(false);
    expect(spawnImpl).not.toHaveBeenCalled();
    expect(app.quit).not.toHaveBeenCalled();
  });

  it('matches the Squirrel shortcut app user model id', () => {
    expect(WINDOWS_APP_USER_MODEL_ID).toBe('com.squirrel.TheInstitute.TheInstitute');
  });
});
