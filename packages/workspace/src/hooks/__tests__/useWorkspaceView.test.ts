import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { workspaceStorageKey } from '../../services/runtimeConfig';
import { useWorkspaceView } from '../useWorkspaceView';

const KEY = workspaceStorageKey('workspace-view-v1');

const readMapAfter = (stored: Record<string, unknown>) => {
  window.localStorage.setItem(KEY, JSON.stringify({ mode: 'nodes', splitRatio: 0.5, showSettings: true, ...stored }));
  const { result } = renderHook(() => useWorkspaceView({ chatOpen: false, notesOpen: false, presentation: false }));
  return result.current.map;
};

describe('the stored map choice', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it.each([
    [{}, 'open'],
    [{ map: 'open' }, 'open'],
    [{ map: 'off' }, 'off'],
    [{ map: 'minimized' }, 'off'],
    [{ mapOpen: false }, 'off'],
    [{ mapOpen: false, map: 'open' }, 'open'],
  ])('reads %j as %s', (stored, expected) => {
    expect(readMapAfter(stored)).toBe(expected);
  });
});
