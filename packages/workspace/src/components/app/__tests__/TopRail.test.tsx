import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceView } from '../../../hooks/useWorkspaceView';
import type { WorkspaceMode, WorkspacePane } from '../../../utils/workspaceLayout';
import { TopRail } from '../TopRail';

const showRail = (mode: WorkspaceMode, activePane: WorkspacePane, isToolbarHidden = false) => {
  const setActivePane = vi.fn();
  const view = {
    layout: { effectiveMode: mode, splitAvailable: true, insetLeft: 0, insetRight: 0, footerScope: 'workspace' }, activePane, setActivePane,
  } as unknown as WorkspaceView;
  render(
    <TopRail
      railRef={() => undefined}
      fit={{ isStacked: false, toolbarScale: 1 }}
      view={view}
      isToolbarHidden={isToolbarHidden}
      leadingClassName="justify-start"
      style={{}}
      leading={<span>File</span>}
      notice={<span>New image</span>}
      canvasToolbar={<button type="button">Brush</button>}
      nodeToolbar={<button type="button">Group</button>}
      trailing={<span>Zoom</span>}
    />,
  );
  return { setActivePane };
};

describe('TopRail', () => {
  afterEach(cleanup);

  it('shows the toolbar of the open view', () => {
    showRail('nodes', 'nodes');
    expect(screen.getByRole('button').textContent).toBe('Group');
    cleanup();
    showRail('canvas', 'canvas');
    expect(screen.getByRole('button').textContent).toBe('Brush');
  });

  it('shows both toolbars in the split view, and using one makes its side active', () => {
    const { setActivePane } = showRail('split', 'canvas');
    const onCanvas = within(screen.getByRole('group', { name: 'Canvas view' })).getByRole('button', { name: 'Brush' });
    const onNodes = within(screen.getByRole('group', { name: 'Node view' })).getByRole('button', { name: 'Group' });
    fireEvent.pointerDown(onNodes);
    expect(setActivePane).toHaveBeenLastCalledWith('nodes');
    fireEvent.pointerDown(onCanvas);
    expect(setActivePane).toHaveBeenLastCalledWith('canvas');
  });

  it('shows a new result under the top line in the split view, so the toolbars stay in place', () => {
    showRail('nodes', 'nodes');
    expect(within(screen.getByTestId('top-control-rail-leading')).getByText('New image')).toBeTruthy();
    cleanup();
    showRail('split', 'canvas');
    expect(within(screen.getByTestId('top-control-rail-leading')).queryByText('New image')).toBeNull();
    expect(within(screen.getByTestId('top-control-rail-notice')).getByText('New image')).toBeTruthy();
  });

  it('glows under the toolbar of the active side, and only in the split view', () => {
    showRail('split', 'canvas');
    expect(within(screen.getByRole('group', { name: 'Canvas view' })).getByTestId('pane-focus-glow')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Node view' })).queryByTestId('pane-focus-glow')).toBeNull();
    cleanup();
    showRail('split', 'nodes');
    expect(within(screen.getByRole('group', { name: 'Node view' })).getByTestId('pane-focus-glow')).toBeTruthy();
    expect(screen.getAllByTestId('pane-focus-glow')).toHaveLength(1);
    cleanup();
    showRail('nodes', 'nodes');
    expect(screen.queryByTestId('pane-focus-glow')).toBeNull();
  });

  it('puts both away while an item is cropped or transformed', () => {
    showRail('split', 'canvas', true);
    for (const pane of ['canvas', 'nodes']) {
      expect(screen.getByTestId(`top-control-rail-${pane}-toolbar`).hasAttribute('inert')).toBe(true);
    }
  });
});
