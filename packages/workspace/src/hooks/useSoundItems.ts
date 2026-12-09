import { useEffect, useMemo, useState } from 'react';
import type { CanvasImage } from '../types';
import { detectMediaAudio, type AudioDecoder } from '../utils/detectMediaAudio';

const probeResults = new WeakMap<File, boolean>();
const probesInFlight = new WeakSet<File>();

const knownToHaveSound = (item: CanvasImage) => item.mediaType === 'audio' || (item.mediaType === 'video' && item.hasAudio === true);

const needsProbe = (item: CanvasImage) => item.mediaType === 'video' && item.hasAudio !== true && Boolean(item.file) && !probeResults.has(item.file) && !probesInFlight.has(item.file);

export const useSoundItems = (enabled: boolean, images: readonly CanvasImage[], decode?: AudioDecoder): ReadonlySet<string> | null => {
  const [probeRevision, setProbeRevision] = useState(0);
  const pending = useMemo(() => (enabled ? images.filter(needsProbe) : []), [enabled, images, probeRevision]);

  useEffect(() => {
    const next = pending[0];
    if (!next) return;
    probesInFlight.add(next.file);
    void detectMediaAudio(next.file, decode).then(hasSound => {
      probeResults.set(next.file, hasSound);
      probesInFlight.delete(next.file);
      setProbeRevision(revision => revision + 1);
    });
  }, [decode, pending]);

  return useMemo(() => {
    if (!enabled) return null;
    return new Set(images.filter(item => knownToHaveSound(item) || (item.mediaType === 'video' && probeResults.get(item.file) === true)).map(item => item.id));
  }, [enabled, images, probeRevision]);
};
