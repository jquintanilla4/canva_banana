import { useEffect, useRef } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { CanvasImage } from '../../types';
import type { VideoFrameRole } from '../../utils/videoFrameRoles';
import { CancelIcon } from '../Icons';

type PromptFrame = { role: VideoFrameRole; id: string | null | undefined };

interface PromptFrameInputsProps {
  images: readonly CanvasImage[];
  startId?: string;
  endId: string | null;
  referenceIds: readonly string[];
  referenceLabels: Readonly<Record<string, string>>;
  onRemove: (role: VideoFrameRole, id: string) => void;
}

const roleLabels = {
  start: 'canvas.videoTimeline.startFrame',
  end: 'canvas.videoTimeline.endFrame',
  reference: 'canvas.videoTimeline.referenceImage',
} as const;

function FrameThumbnail({ image }: { image: CanvasImage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (canvas && image.naturalWidth > 0 && image.naturalHeight > 0) {
      const context = canvas.getContext('2d');
      if (!context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.drawImage(image.element, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }
  }, [image.element, image.naturalWidth, image.naturalHeight]);

  return <canvas ref={ref} width={64} height={42} aria-hidden="true" className="h-4 w-6 rounded-sm bg-black/30" />;
}

export function PromptFrameInputs({ images, startId, endId, referenceIds, referenceLabels, onRemove }: PromptFrameInputsProps) {
  const { t } = useLocale();
  const candidates: PromptFrame[] = [
    { role: 'start', id: startId },
    { role: 'end', id: endId },
    ...referenceIds.map(id => ({ role: 'reference' as const, id })),
  ];
  const frames = candidates.flatMap(({ id, role }) => {
    if (!id) return [];
    const image = images.find(item => item.id === id && item.mediaType === 'image' && item.metadata?.videoFrame);
    return image ? [{ image, role }] : [];
  });
  if (!frames.length) return null;

  return (
    <div className="flex min-w-0 gap-1.5 overflow-x-auto px-2.5 pb-1.5" data-testid="prompt-frame-inputs">
      {frames.map(({ image, role }) => {
        const label = t(roleLabels[role]);
        return (
          <div key={image.id} className="flex shrink-0 items-center gap-1.5 rounded-md border border-sky-300/20 bg-sky-300/8 py-0.5 pl-1 pr-0.5 text-xs text-sky-100">
            <FrameThumbnail image={image} />
            <span>{label}</span>
            {role === 'reference' && referenceLabels[image.id] && <span className="text-sky-300">{referenceLabels[image.id]}</span>}
            <button
              type="button"
              onClick={() => onRemove(role, image.id)}
              aria-label={t('canvas.videoTimeline.removeFrameInput', { role: label })}
              className="grid size-5 place-items-center rounded-sm text-sky-100/65 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-sky-300"
            >
              <CancelIcon className="size-2.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
