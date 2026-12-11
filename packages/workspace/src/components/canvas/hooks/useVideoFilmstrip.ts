import { useEffect, useState } from 'react';

export type FilmstripState = {
  frames: readonly string[];
  status: 'loading' | 'ready' | 'unavailable';
};

function waitForMedia(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener(event, completed);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', failed);
    };
    const completed = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error('Video preview unavailable.')); };
    const timeout = setTimeout(failed, 15000);
    video.addEventListener(event, completed, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', failed, { once: true });
    if (signal.aborted) failed();
  });
}

function frameBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Video preview unavailable.')), 'image/jpeg', 0.7);
  });
}

export function useVideoFilmstrip(video: HTMLVideoElement, duration: number, sourceFile: File): FilmstripState {
  const [state, setState] = useState<FilmstripState>({ frames: [], status: 'loading' });

  useEffect(() => {
    setState({ frames: [], status: 'loading' });
    const source = video.currentSrc || video.src;
    if (!source || duration <= 0) return;
    const controller = new AbortController();
    const urls: string[] = [];
    const decoder = document.createElement('video');
    decoder.muted = true;
    decoder.preload = 'auto';
    decoder.playsInline = true;
    decoder.crossOrigin = video.crossOrigin;
    const run = async () => {
      try {
        const loaded = waitForMedia(decoder, 'loadeddata', controller.signal);
        decoder.src = source;
        decoder.load();
        await loaded;
        const canvas = document.createElement('canvas');
        canvas.width = 144;
        canvas.height = 90;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Video preview unavailable.');
        for (let index = 0; index < 10; index += 1) {
          controller.signal.throwIfAborted();
          const time = Math.min(duration * (index + 0.5) / 10, Math.max(0, duration - 0.001));
          if (Math.abs(decoder.currentTime - time) > 0.000001) {
            const sought = waitForMedia(decoder, 'seeked', controller.signal);
            decoder.currentTime = time;
            await sought;
          }
          controller.signal.throwIfAborted();
          const scale = Math.max(canvas.width / decoder.videoWidth, canvas.height / decoder.videoHeight);
          const width = decoder.videoWidth * scale;
          const height = decoder.videoHeight * scale;
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.drawImage(decoder, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
          const blob = await frameBlob(canvas);
          controller.signal.throwIfAborted();
          urls.push(URL.createObjectURL(blob));
          setState({ frames: [...urls], status: index === 9 ? 'ready' : 'loading' });
        }
      } catch {
        if (!controller.signal.aborted) setState({ frames: [...urls], status: 'unavailable' });
      }
    };
    void run();
    return () => {
      controller.abort();
      decoder.pause();
      decoder.removeAttribute('src');
      decoder.load();
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [video, duration, sourceFile]);

  return state;
}
