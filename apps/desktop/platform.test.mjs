import { describe, expect, it } from 'vitest';
import {
  getPythonBackendExecutableName,
  isLinux,
  isMac,
  isWindows,
  sanitizeWindowsFileName,
  withExecutableExtension,
} from './platform.mjs';
import { sanitizeSnapshotFileName } from './file-menu-utils.mjs';
import { sanitizeMediaArchiveFileName } from './media-archive-write-controller.mjs';

describe('platform helpers', () => {
  it('identifies platforms from an injected value', () => {
    expect(isWindows('win32')).toBe(true);
    expect(isWindows('darwin')).toBe(false);
    expect(isMac('darwin')).toBe(true);
    expect(isMac('linux')).toBe(false);
    expect(isLinux('linux')).toBe(true);
    expect(isLinux('win32')).toBe(false);
  });

  it('adds .exe only on Windows', () => {
    expect(withExecutableExtension('tool', 'win32')).toBe('tool.exe');
    expect(withExecutableExtension('tool', 'darwin')).toBe('tool');
    expect(getPythonBackendExecutableName('win32')).toBe('canva-banana-python-backend.exe');
    expect(getPythonBackendExecutableName('darwin')).toBe('canva-banana-python-backend');
  });
});

describe('sanitizeWindowsFileName', () => {
  it('replaces characters Windows forbids in file names', () => {
    expect(sanitizeWindowsFileName('scene: v2 <final>?.bcsnap')).toBe('scene_ v2 _final__.bcsnap');
    expect(sanitizeWindowsFileName('a"b|c*d')).toBe('a_b_c_d');
    expect(sanitizeWindowsFileName('tab\tname')).toBe('tab_name');
  });

  it('strips trailing dots and spaces', () => {
    expect(sanitizeWindowsFileName('scene.bcsnap. . ')).toBe('scene.bcsnap');
    expect(sanitizeWindowsFileName('...')).toBe('');
  });

  it('prefixes reserved device names with or without extensions', () => {
    expect(sanitizeWindowsFileName('CON')).toBe('_CON');
    expect(sanitizeWindowsFileName('nul.bcsnap')).toBe('_nul.bcsnap');
    expect(sanitizeWindowsFileName('com1.zip')).toBe('_com1.zip');
    expect(sanitizeWindowsFileName('LPT9')).toBe('_LPT9');
    expect(sanitizeWindowsFileName('console.bcsnap')).toBe('console.bcsnap');
  });

  it('leaves ordinary names unchanged', () => {
    expect(sanitizeWindowsFileName('My Scene (1).bcsnap')).toBe('My Scene (1).bcsnap');
  });
});

describe('save dialog file name sanitizers', () => {
  it('apply Windows-safe names to snapshot suggestions on Windows', () => {
    expect(sanitizeSnapshotFileName('Scene: Final?.bcsnap', 'win32')).toBe('Scene_ Final_.bcsnap');
    expect(sanitizeSnapshotFileName('aux.bcsnap', 'win32')).toBe('_aux.bcsnap');
    expect(sanitizeSnapshotFileName('...', 'win32')).toBe('banana-canvas-snapshot.bcsnap');
  });

  it('keep macOS snapshot suggestions unchanged', () => {
    expect(sanitizeSnapshotFileName('Scene: Final?.bcsnap', 'darwin')).toBe('Scene: Final?.bcsnap');
    expect(sanitizeSnapshotFileName('aux.bcsnap', 'darwin')).toBe('aux.bcsnap');
    expect(sanitizeSnapshotFileName('...', 'darwin')).toBe('...');
  });

  it('apply Windows-safe names to media archive suggestions on Windows', () => {
    expect(sanitizeMediaArchiveFileName('media?.zip', 'win32')).toBe('media_.zip');
    expect(sanitizeMediaArchiveFileName('con', 'win32')).toBe('_con.zip');
    expect(sanitizeMediaArchiveFileName('export.', 'win32')).toBe('export.zip');
  });

  it('keep macOS media archive suggestions unchanged', () => {
    expect(sanitizeMediaArchiveFileName('media?.zip', 'darwin')).toBe('media?.zip');
    expect(sanitizeMediaArchiveFileName('con', 'darwin')).toBe('con.zip');
    expect(sanitizeMediaArchiveFileName('export.', 'darwin')).toBe('export..zip');
  });
});
