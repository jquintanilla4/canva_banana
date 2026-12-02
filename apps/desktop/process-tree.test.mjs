import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { getTaskkillPath, terminateProcessTree } from './process-tree.mjs';

const createChild = (overrides = {}) => Object.assign(new EventEmitter(), {
  pid: 4242,
  exitCode: null,
  signalCode: null,
  kill: vi.fn(),
  ...overrides,
});

const createSpawn = () => {
  const taskkill = new EventEmitter();
  const spawnImpl = vi.fn(() => taskkill);
  return { spawnImpl, taskkill };
};

describe('terminateProcessTree', () => {
  it('sends SIGTERM to the direct child on POSIX platforms', () => {
    const child = createChild();
    const { spawnImpl } = createSpawn();

    terminateProcessTree(child, { platform: 'darwin', spawnImpl });

    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it('kills the whole Windows process tree with a hidden taskkill', () => {
    const child = createChild();
    const { spawnImpl, taskkill } = createSpawn();

    terminateProcessTree(child, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, spawnImpl });
    taskkill.emit('exit', 0);

    expect(spawnImpl).toHaveBeenCalledWith(
      'C:\\Windows\\System32\\taskkill.exe',
      ['/pid', '4242', '/T', '/F'],
      { stdio: 'ignore', windowsHide: true },
    );
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('falls back to killing the direct child when taskkill fails', () => {
    const child = createChild();
    const { spawnImpl, taskkill } = createSpawn();

    terminateProcessTree(child, { platform: 'win32', env: {}, spawnImpl });
    taskkill.emit('exit', 1);

    expect(child.kill).toHaveBeenCalledWith();
  });

  it('falls back to killing the direct child when taskkill cannot start', () => {
    const child = createChild();
    const { spawnImpl, taskkill } = createSpawn();

    terminateProcessTree(child, { platform: 'win32', env: {}, spawnImpl });
    taskkill.emit('error', new Error('ENOENT'));

    expect(child.kill).toHaveBeenCalledTimes(1);
  });

  it('skips taskkill for Windows children that already exited', () => {
    const child = createChild({ exitCode: 0 });
    const { spawnImpl } = createSpawn();

    terminateProcessTree(child, { platform: 'win32', env: {}, spawnImpl });

    expect(spawnImpl).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('resolves taskkill from SystemRoot when available', () => {
    expect(getTaskkillPath({ SystemRoot: 'D:\\Win' })).toBe('D:\\Win\\System32\\taskkill.exe');
    expect(getTaskkillPath({})).toBe('taskkill.exe');
  });
});
