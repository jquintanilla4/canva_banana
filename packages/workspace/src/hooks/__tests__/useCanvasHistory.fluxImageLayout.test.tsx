import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCanvasHistory } from '../useCanvasHistory';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

describe('useCanvasHistory (FLUX image layout)', () => {
  const layout = {
    anchor: { x: 50, y: 75, width: 960 },
    regions: [{ label: 'Subject', description: 'An owl', box: { xMin: 0.1, yMin: 0.2, xMax: 0.4, yMax: 0.6 } }],
  };
  const emptyState = { images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH };

  it('tracks saved layout creation, resizing, deletion, and restoration', () => {
    const { result } = renderHook(() => useCanvasHistory(emptyState));
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: layout })));
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: { ...layout, anchor: { ...layout.anchor, width: 480 } } })));
    expect(result.current.fluxImageLayout?.anchor?.width).toBe(480);
    act(() => result.current.undo());
    expect(result.current.fluxImageLayout).toEqual(layout);
    act(() => result.current.undo());
    expect(result.current.fluxImageLayout).toBeUndefined();
    act(() => result.current.redo());
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: undefined })));
    expect(result.current.fluxImageLayout).toBeUndefined();
    act(() => result.current.undo());
    expect(result.current.fluxImageLayout).toEqual(layout);
  });

  it('preserves layout during unrelated live commits and restores checkpoint state', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setLiveNotes([{ id: 'note', text: 'Draft' }]));
    act(() => result.current.commit());
    expect(result.current.fluxImageLayout).toEqual(layout);
    const checkpoint = result.current.historyStatesRef.current[0];
    act(() => result.current.resetHistory(emptyState));
    expect(result.current.fluxImageLayout).toBeUndefined();
    act(() => result.current.resetHistory(checkpoint));
    expect(result.current.fluxImageLayout).toEqual(layout);
  });

  it('undoes and redoes prompt rewrites atomically without making prompt typing an undo step', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject'));
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: undefined }), value => value.replace('@Subject', 'Subject')));
    expect(result.current.prompt).toBe('Paint Subject');
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint @Subject');
    expect(result.current.fluxImageLayout).toEqual(layout);
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('Paint Subject');
    expect(result.current.fluxImageLayout).toBeUndefined();
  });

  it('keeps later prompt typing when undoing and redoing a layout rewrite', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject'));
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: undefined }), value => value.replace('@Subject', 'Subject')));
    act(() => result.current.setPrompt('A different prompt'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('A different prompt');
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('A different prompt');
  });

  it('restores deleted mentions without overwriting surrounding edits or ambiguous plain labels', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject at dusk'));
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: undefined }), { remove: ['Subject'] }));
    act(() => result.current.setPrompt('Paint Subject by the lake'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint @Subject by the lake');
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('Paint Subject by the lake');
    act(() => result.current.setPrompt('Paint Subject by the lake. Keep the word Subject.'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint Subject by the lake. Keep the word Subject.');
    act(() => result.current.redo());
    act(() => result.current.setPrompt('Add the word Subject to the caption'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Add the word Subject to the caption');
  });

  it('restores only the original tagged occurrence when the prompt also contains a plain label', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject next to a Subject'));
    act(() => result.current.setState(state => ({ ...state, fluxImageLayout: undefined }), { remove: ['Subject'] }));
    act(() => result.current.setPrompt('Paint Subject beside a Subject'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint @Subject beside a Subject');
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('Paint Subject beside a Subject');
  });

  it.each([', at dusk', '. Add a moon.', '; at dusk', 'を配置'])('restores a renamed mention without removing appended text %s', suffix => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject'));
    act(() => result.current.setState(state => ({
      ...state, fluxImageLayout: { ...layout, regions: layout.regions.map(region => ({ ...region, label: 'Owl' })) },
    }), { from: 'Subject', to: 'Owl' }));
    act(() => result.current.setPrompt(`Paint @Owl${suffix}`));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe(`Paint @Subject${suffix}`);
    act(() => result.current.redo());
    expect(result.current.prompt).toBe(`Paint @Owl${suffix}`);
  });

  it('renames mentions on undo and redo while keeping edits between them', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject at dusk with @Subject.'));
    act(() => result.current.setState(state => ({
      ...state, fluxImageLayout: { ...layout, regions: layout.regions.map(region => ({ ...region, label: 'Owl' })) },
    }), { from: 'Subject', to: 'Owl' }));
    act(() => result.current.setPrompt('Paint @Owl by the lake with @Owl. Keep @Owlhouse.'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint @Subject by the lake with @Subject. Keep @Owlhouse.');
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('Paint @Owl by the lake with @Owl. Keep @Owlhouse.');
  });

  it('preserves a preexisting mention of the new label when undoing a rename', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: layout }));
    act(() => result.current.setPrompt('Paint @Subject, keep literal @Owl'));
    act(() => result.current.setState(state => ({
      ...state, fluxImageLayout: { ...layout, regions: layout.regions.map(region => ({ ...region, label: 'Owl' })) },
    }), { from: 'Subject', to: 'Owl' }));
    act(() => result.current.setPrompt('Paint @Owl beside a lake, keep literal @Owl'));
    act(() => result.current.undo());
    expect(result.current.prompt).toBe('Paint @Subject beside a lake, keep literal @Owl');
    act(() => result.current.redo());
    expect(result.current.prompt).toBe('Paint @Owl beside a lake, keep literal @Owl');
  });

  it('materializes a legacy anchor without adding an undo entry', () => {
    const { result } = renderHook(() => useCanvasHistory({ ...emptyState, fluxImageLayout: { regions: layout.regions } }));
    act(() => result.current.replaceState(state => ({ ...state, fluxImageLayout: layout })));
    expect(result.current.fluxImageLayout).toEqual(layout);
    expect(result.current.canUndo).toBe(false);
  });
});
