import { useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasImage } from '../types';
import { detectMediaAudio, type AudioDecoder } from '../utils/detectMediaAudio';

type ProbeResults = ReadonlyMap<File, boolean>;

const knownToHaveSound = (item: CanvasImage) => item.mediaType === 'audio' || (item.mediaType === 'video' && item.hasAudio === true);

const needsProbe = (item: CanvasImage, probed: ProbeResults) => item.mediaType === 'video' && item.hasAudio !== true && Boolean(item.file) && !probed.has(item.file);

const keepCurrentFiles = (probed: ProbeResults, images: readonly CanvasImage[], file: File, hasSound: boolean): ProbeResults => {
  const current = new Set(images.map(item => item.file));
  const next = new Map([...probed].filter(([probedFile]) => current.has(probedFile)));
  next.set(file, hasSound);
  return next;
};

export const useSoundItems = (enabled: boolean, images: readonly CanvasImage[], decode?: AudioDecoder): ReadonlySet<string> | null => {
  const [probed, setProbed] = useState<ProbeResults>(() => new Map());
  const probing = useRef(false);
  const latestImages = useRef(images);
  useEffect(() => { latestImages.current = images; }, [images]);
  const nextFile = enabled ? images.find(item => needsProbe(item, probed))?.file : undefined;

  useEffect(() => {
    if (!nextFile || probing.current) return;
    probing.current = true;
    void detectMediaAudio(nextFile, decode).then(hasSound => {
      probing.current = false;
      setProbed(current => keepCurrentFiles(current, latestImages.current, nextFile, hasSound));
    });
  }, [decode, nextFile, probed]);

  return useMemo(() => {
    if (!enabled) return null;
    return new Set(images.filter(item => knownToHaveSound(item) || (item.mediaType === 'video' && probed.get(item.file) === true)).map(item => item.id));
  }, [enabled, images, probed]);
};
