import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { CanvasEditApi } from '../components/Canvas';
import { isWorkspaceEventTarget } from '../services/runtimeConfig';
import type { Point } from '../types';
import { isTextInput } from '../utils/textInput';

type FilePasteArgs = {
  disabled: boolean;
  isNodePaneActive: boolean;
  canvasViewApiRef: RefObject<CanvasEditApi | null>;
  addToNodes: (files: readonly File[]) => void;
  addToCanvas: (files: readonly File[], point: Point) => void;
};

const getCanvasCenter = (canvas: CanvasEditApi | null): Point => {
  const view = canvas?.getView();
  return view ? { x: (view.width / 2 - view.pan.x) / view.scale, y: (view.height / 2 - view.pan.y) / view.scale } : { x: 0, y: 0 };
};

export function useFilePaste(args: FilePasteArgs): void {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const { disabled, isNodePaneActive, canvasViewApiRef, addToNodes, addToCanvas } = latest.current;
      const files = [...event.clipboardData?.files ?? []];
      if (disabled || files.length === 0 || event.defaultPrevented || !isWorkspaceEventTarget(event.target) || isTextInput(event.target)) return;
      event.preventDefault();
      if (isNodePaneActive) addToNodes(files);
      else addToCanvas(files, getCanvasCenter(canvasViewApiRef.current));
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);
}
