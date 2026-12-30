import { describe, expect, it, vi } from 'vitest';
import { createLeaveGuard, createSettingsChange } from './leave-guard.mjs';

const createEvent = () => ({ preventDefault: vi.fn() });

describe('createLeaveGuard', () => {
  it('never asks while nothing is running', () => {
    const ask = vi.fn(() => false);
    const quit = vi.fn();
    const guard = createLeaveGuard({ ask });
    const event = createEvent();
    guard.handleQuit(quit)(event);
    expect(ask).not.toHaveBeenCalled();
    expect(quit).toHaveBeenCalledWith(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('stops quitting before the services are shut down when the person stays', () => {
    const quit = vi.fn();
    const guard = createLeaveGuard({ ask: () => false });
    guard.setRunning(true);
    const event = createEvent();
    guard.handleQuit(quit)(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(quit).not.toHaveBeenCalled();
  });

  it('asks once for a quit that also closes the window', () => {
    const ask = vi.fn(() => true);
    const guard = createLeaveGuard({ ask });
    guard.setRunning(true);
    guard.handleQuit(vi.fn())(createEvent());
    const unload = createEvent();
    guard.handleUnload(unload);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(unload.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('keeps the page when the person stays, and asks again the next time', () => {
    const ask = vi.fn(() => false);
    const guard = createLeaveGuard({ ask });
    guard.setRunning(true);
    const unload = createEvent();
    guard.handleUnload(unload);
    guard.handleUnload(unload);
    expect(unload.preventDefault).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('forgets the answer and the run once a new page has loaded', () => {
    const ask = vi.fn(() => true);
    const guard = createLeaveGuard({ ask });
    guard.setRunning(true);
    guard.confirmLeave();
    guard.reset();
    expect(guard.confirmLeave()).toBe(true);
    guard.setRunning(true);
    guard.confirmLeave();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('lets a page leave when only the page itself asked to be kept', () => {
    const unload = createEvent();
    createLeaveGuard({ ask: () => false }).handleUnload(unload);
    expect(unload.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('holds a confirmed answer while the services stop, whatever the page reports', () => {
    const ask = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const guard = createLeaveGuard({ ask });
    const quit = vi.fn();
    guard.setRunning(true);
    guard.handleQuit(quit)(createEvent());
    guard.setRunning(false);
    guard.setRunning(true);
    guard.handleQuit(quit)(createEvent());
    const unload = createEvent();
    guard.handleUnload(unload);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(quit).toHaveBeenCalledTimes(2);
    expect(unload.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('holds a quit that needed no question when a node starts during the shutdown', () => {
    const ask = vi.fn(() => false);
    const guard = createLeaveGuard({ ask });
    guard.handleQuit(vi.fn())(createEvent());
    guard.setRunning(true);
    const unload = createEvent();
    guard.handleUnload(unload);
    expect(ask).not.toHaveBeenCalled();
    expect(unload.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('tells the page that it is leaving only after the person confirmed', () => {
    const ask = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const guard = createLeaveGuard({ ask });
    guard.setRunning(true);
    guard.handleQuit(vi.fn())(createEvent());
    expect(guard.isLeaving()).toBe(false);
    guard.handleQuit(vi.fn())(createEvent());
    expect(guard.isLeaving()).toBe(true);
    guard.reset();
    expect(guard.isLeaving()).toBe(false);
  });
});

describe('createSettingsChange', () => {
  const setup = answer => {
    const ask = vi.fn(() => answer);
    const reload = vi.fn();
    const guard = createLeaveGuard({ ask });
    guard.setRunning(true);
    return { ask, reload, guard, changeSettings: createSettingsChange({ leaveGuard: guard, getStatus: () => ({ saved: 1 }), reload }) };
  };

  it('changes nothing and says so when the person stays', async () => {
    const { ask, reload, changeSettings } = setup(false);
    const change = vi.fn(async () => true);
    await expect(changeSettings('window', change)).resolves.toEqual({ saved: 1, notApplied: true });
    expect(ask).toHaveBeenCalledWith('settings');
    expect(change).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('asks before the change and not again for the reload', async () => {
    const { ask, reload, guard, changeSettings } = setup(true);
    const change = vi.fn(async () => {
      expect(ask).toHaveBeenCalledTimes(1);
      return true;
    });
    await expect(changeSettings('window', change)).resolves.toEqual({ saved: 1 });
    expect(reload).toHaveBeenCalledWith('window');
    guard.setRunning(false);
    guard.setRunning(true);
    guard.handleUnload(createEvent());
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the page stays open', async () => false],
    ['the change fails', async () => { throw new Error('Disk full'); }],
  ])('asks again later when %s', async (_name, change) => {
    const { ask, reload, guard, changeSettings } = setup(true);
    await changeSettings('window', change).catch(() => {});
    expect(reload).not.toHaveBeenCalled();
    guard.handleUnload(createEvent());
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
