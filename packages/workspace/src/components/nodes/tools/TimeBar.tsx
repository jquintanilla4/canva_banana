import type { KeyboardEvent } from 'react';
import { getTimeStep } from '../../../services/nodeGraph/toolSettings';

type TimeThumb = { id: string; label: string; value: number; text: string };

type TimeBarProps = {
  duration: number | undefined;
  thumbs: readonly TimeThumb[];
  fill: { from: number; to: number };
  imageUrl?: string;
  height?: number;
  onChange: (thumbId: string, seconds: number) => void;
  onCommit: () => void;
  onCancel: () => void;
};

const THUMB_WIDTH = 10;
const THUMB_CLASS_NAME = [
  'pointer-events-none absolute inset-y-0 m-0 h-full appearance-none bg-transparent outline-none',
  '[&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:bg-transparent',
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-[10px] [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[3px] [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-black/60 [&::-webkit-slider-thumb]:bg-white',
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-full [&::-moz-range-thumb]:w-[10px] [&::-moz-range-thumb]:cursor-ew-resize [&::-moz-range-thumb]:rounded-[3px] [&::-moz-range-thumb]:border-black/60 [&::-moz-range-thumb]:bg-white',
  'focus-visible:[&::-webkit-slider-thumb]:bg-sky-300 focus-visible:[&::-moz-range-thumb]:bg-sky-300 disabled:opacity-40 disabled:[&::-webkit-slider-thumb]:cursor-default',
].join(' ');

export const TimeBar = ({ duration, thumbs, fill, imageUrl, height = 18, onChange, onCommit, onCancel }: TimeBarProps) => {
  const length = duration ?? 0;
  const step = getTimeStep(length);
  const max = Math.max(step, Math.ceil(length / step - 1e-6) * step);
  const toPercent = (seconds: number) => Math.min(100, Math.max(0, (seconds / max) * 100));
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    onCancel();
  };
  return (
    <div className="nodrag nopan relative mx-[5px] min-w-0 flex-1" style={{ height }} data-testid="node-time-bar">
      <div className="absolute inset-0 overflow-hidden rounded-[4px] border border-[#2b313b] bg-[#0c0e12]" aria-hidden="true">
        {imageUrl && <img src={imageUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full object-fill opacity-90" />}
        {duration !== undefined && !imageUrl && <span className="absolute inset-y-0 bg-[#1e3a5f]" style={{ left: `${toPercent(fill.from)}%`, right: `${100 - toPercent(fill.to)}%` }} />}
        {duration !== undefined && imageUrl && (
          <>
            <span className="absolute inset-y-0 left-0 bg-black/65" style={{ width: `${toPercent(fill.from)}%` }} />
            <span className="absolute inset-y-0 right-0 bg-black/65" style={{ width: `${100 - toPercent(fill.to)}%` }} />
          </>
        )}
      </div>
      {thumbs.map(({ id, label, value, text }) => (
        <input
          key={id}
          type="range"
          min={0}
          max={max}
          step={step}
          value={Math.min(max, value)}
          disabled={duration === undefined}
          aria-label={label}
          aria-valuetext={text}
          onChange={event => onChange(id, Number(event.target.value))}
          onPointerUp={onCommit}
          onKeyDown={handleKeyDown}
          onKeyUp={onCommit}
          onBlur={onCommit}
          className={THUMB_CLASS_NAME}
          style={{ left: -THUMB_WIDTH / 2, width: `calc(100% + ${THUMB_WIDTH}px)` }}
        />
      ))}
    </div>
  );
};
