import { useRef, useState } from 'react';
import type { CanvasImage } from '../types';
import type { AppState } from './useCanvasHistory';

export const useSvgLayerEditor = (
  getDocument: () => { state: AppState },
  setState: (update: (state: AppState) => AppState) => void,
) => {
  const [image, setImage] = useState<CanvasImage | null>(null);
  const session = useRef(0);
  const currentSession = session.current;
  const close = () => {
    session.current++;
    setImage(null);
  };
  const apply = (edited: CanvasImage) => {
    if (!image || currentSession !== session.current) return;
    const matches = (item: CanvasImage) => item.id === image.id && item.file === image.file;
    if (!getDocument().state.images.some(matches)) throw new Error('The selected SVG has changed.');
    setState(state => ({
      ...state,
      images: state.images.map(item => matches(item)
        ? { ...item, file: edited.file, element: edited.element, metadata: { ...item.metadata, source: 'derived', revision: edited.metadata?.revision } }
        : item),
    }));
    close();
  };
  return { image, open: setImage, close, apply };
};
