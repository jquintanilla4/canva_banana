import { useEffect, useRef } from 'react';

interface VideoTrimPreviewProps {
  video: HTMLVideoElement;
  label: string;
}

export function VideoTrimPreview({ video, label }: VideoTrimPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let animation: number | null = null;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      const scale = Math.min(1, 960 / video.videoWidth, 540 / video.videoHeight);
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext('2d');
      context?.clearRect(0, 0, width, height);
      context?.drawImage(video, 0, 0, width, height);
    };
    const tick = () => {
      draw();
      animation = video.paused ? null : requestAnimationFrame(tick);
    };
    const play = () => { if (animation === null) tick(); };
    const events = ['seeked', 'loadeddata', 'timeupdate', 'pause'] as const;
    events.forEach(event => video.addEventListener(event, draw));
    video.addEventListener('play', play);
    draw();
    if (!video.paused) play();
    return () => {
      if (animation !== null) cancelAnimationFrame(animation);
      events.forEach(event => video.removeEventListener(event, draw));
      video.removeEventListener('play', play);
    };
  }, [video]);

  return (
    <div className="mx-2 mb-4 overflow-hidden rounded-lg bg-black/70" style={{ height: 'min(270px, max(96px, calc(100vh - 570px)))' }}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="h-full w-full object-contain" />
    </div>
  );
}
