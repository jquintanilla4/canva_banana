import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { item } from '../../services/nodeGraph/__tests__/fixtures';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';
import type { AppState } from '../useCanvasHistory';
import { useSvgLayerEditor } from '../useSvgLayerEditor';

describe('useSvgLayerEditor', () => {
  it('keeps the revision of the edit, so nodes that used the old image are out of date', () => {
    const image = item('logo');
    let state: AppState = { images: [image], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH };
    const { result } = renderHook(() => useSvgLayerEditor(() => ({ state }), update => { state = update(state); }));
    act(() => result.current.open(image));
    act(() => result.current.apply({ ...image, file: new File([], 'logo.bin'), metadata: { source: 'derived', revision: 'r2' } }));
    expect(state.images[0].metadata).toEqual({ source: 'derived', revision: 'r2' });
  });
});
