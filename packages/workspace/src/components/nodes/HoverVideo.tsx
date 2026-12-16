import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNodeActions } from './NodeViewContext';

type HoverVideoProps = {
  source: HTMLVideoElement;
  className: string;
  onShown?: (video: HTMLVideoElement | null) => void;
  onFailed: () => void;
};

export const HoverVideo = ({ source, className, onShown, onFailed }: HoverVideoProps) => {
  const { setSoundFocus } = useNodeActions().items;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isShown, setIsShown] = useState(false);
  const latest = useRef({ onShown, onFailed });
  useLayoutEffect(() => { latest.current = { onShown, onFailed }; });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    let isOpen = true;
    const show = () => {
      setIsShown(true);
      latest.current.onShown?.(video);
    };
    const fail = () => { if (isOpen) latest.current.onFailed(); };
    const startAtShownFrame = () => { video.currentTime = source.currentTime; };
    video.addEventListener('playing', show, { once: true });
    video.addEventListener('error', fail);
    if (source.currentTime > 0) video.addEventListener('loadedmetadata', startAtShownFrame, { once: true });
    video.crossOrigin = source.crossOrigin;
    const play = (): Promise<void> => video.play().catch((error: unknown) => {
      const needsSilence = error instanceof DOMException && error.name === 'NotAllowedError' && !video.muted;
      if (!isOpen || !needsSilence) return fail();
      video.muted = true;
      return play();
    });
    video.muted = false;
    video.preload = 'auto';
    video.src = source.currentSrc || source.src;
    void play();
    return () => {
      isOpen = false;
      video.removeEventListener('playing', show);
      video.removeEventListener('error', fail);
      video.removeEventListener('loadedmetadata', startAtShownFrame);
      video.pause();
      video.removeAttribute('src');
      video.load();
      latest.current.onShown?.(null);
    };
  }, [source]);

  useEffect(() => {
    setSoundFocus('preview');
    return () => setSoundFocus(null);
  }, [setSoundFocus]);

  return (
    <video
      ref={videoRef}
      muted
      loop
      playsInline
      tabIndex={-1}
      aria-hidden="true"
      data-testid="node-hover-video"
      className={`pointer-events-none absolute inset-0 h-full w-full ${isShown ? '' : 'opacity-0'} ${className}`}
    />
  );
};
