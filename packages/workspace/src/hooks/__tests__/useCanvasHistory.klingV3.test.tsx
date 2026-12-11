import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCanvasHistory } from '../useCanvasHistory';
import type { CanvasVideoPromptBar } from '../../types';

const buildKlingV3PromptBar = (): CanvasVideoPromptBar => ({
  id: 'bar-1',
  assignedAreaId: 'area-1',
  modelId: 'fal-ai/kling-video/v3/pro',
  x: 0,
  y: 0,
  width: 920,
  height: 190,
  prompt: 'First shot',
  negativePrompt: '',
  klingV3MultiPrompt: '',
  klingV3Duration: '5',
  klingV3GenerateAudio: true,
  klingV3CfgScale: '0.5',
  klingV3MultiPromptEnabled: false,
  klingV3Shot1Duration: '5',
  klingV3Shot2Duration: '5',
  seedance2Variant: 'reference',
  seedance2VolcengineModel: 'standard',
  seedance2AspectRatio: '16:9',
  seedance2Resolution: '720p',
  seedance2Duration: '5',
  seedance2GenerateAudio: false,
  seedance2CameraFixed: false,
});

describe('useCanvasHistory (Kling v3 prompt bars)', () => {
  it('records a same-length prompt rewrite and a model tier change as history entries', () => {
    const initialBar = buildKlingV3PromptBar();
    const { result } = renderHook(() => useCanvasHistory({ images: [], paths: [], notes: [], videoPromptAreas: [], videoPromptBars: [initialBar] }));
    act(() => { result.current.setState(state => ({ ...state, videoPromptBars: [{ ...initialBar, prompt: 'Final shot' }] })); });
    expect(result.current.videoPromptBars[0].prompt).toBe('Final shot');
    act(() => { result.current.setState(state => ({ ...state, videoPromptBars: [{ ...state.videoPromptBars[0], seedance2VolcengineModel: 'fast' }] })); });
    expect(result.current.videoPromptBars[0].seedance2VolcengineModel).toBe('fast');
    act(() => { result.current.undo(); });
    expect(result.current.videoPromptBars[0]).toMatchObject({ prompt: 'Final shot', seedance2VolcengineModel: 'standard' });
    act(() => { result.current.undo(); });
    expect(result.current.videoPromptBars[0].prompt).toBe('First shot');
  });

  it('commits live same-length Kling v3 multi prompt edits', () => {
    const initialBar = {
      ...buildKlingV3PromptBar(),
      klingV3MultiPrompt: 'shot A',
      klingV3MultiPromptEnabled: true,
    };
    const { result } = renderHook(() => useCanvasHistory({
      images: [],
      paths: [],
      notes: [],
      videoPromptAreas: [],
      videoPromptBars: [initialBar],
    }));

    act(() => {
      result.current.setLiveVideoPromptBars([{
        ...initialBar,
        klingV3MultiPrompt: 'shot B',
      }]);
    });
    act(() => {
      result.current.commit();
    });

    expect(result.current.videoPromptBars[0]).toMatchObject({
      klingV3MultiPrompt: 'shot B',
    });
  });

  it('commits live same-length Kling v3 negative prompt edits', () => {
    const initialBar = {
      ...buildKlingV3PromptBar(),
      negativePrompt: 'no blur',
    };
    const { result } = renderHook(() => useCanvasHistory({
      images: [],
      paths: [],
      notes: [],
      videoPromptAreas: [],
      videoPromptBars: [initialBar],
    }));

    act(() => {
      result.current.setLiveVideoPromptBars([{
        ...initialBar,
        negativePrompt: 'no haze',
      }]);
    });
    act(() => {
      result.current.commit();
    });

    expect(result.current.videoPromptBars[0]).toMatchObject({
      negativePrompt: 'no haze',
    });
  });
});


describe('useCanvasHistory (FLUX image layout)', () => {
  const layout = {
    anchor: { x: 50, y: 75, width: 960 },
    regions: [{ label: 'Subject', description: 'An owl', box: { xMin: 0.1, yMin: 0.2, xMax: 0.4, yMax: 0.6 } }],
  };
  const emptyState = { images: [], paths: [], notes: [], videoPromptAreas: [], videoPromptBars: [] };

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
    act(() => result.current.setLiveVideoPromptBars([buildKlingV3PromptBar()]));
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
