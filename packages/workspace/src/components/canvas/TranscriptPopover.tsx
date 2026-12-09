import { useLocale } from '../../localization/LocaleProvider';
import { formatDuration } from '../../services/audioService';
import type { CanvasTranscript } from '../../types';

type TranscriptPopoverProps = {
  transcript: CanvasTranscript;
  onClose: () => void;
};

export function TranscriptPopover({ transcript, onClose }: TranscriptPopoverProps) {
  const { t } = useLocale();
  const hasSegments = transcript.segments.length > 0;
  return (
    <div
      role="dialog"
      aria-label={t('canvas.transcriptTitle')}
      className="absolute left-1/2 top-full mt-2 w-80 -translate-x-1/2 rounded-md border border-gray-600 bg-gray-900/95 p-3 text-left text-sm text-gray-100 shadow-xl"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold">{t('canvas.transcriptTitle')}</span>
        {transcript.language && <span className="text-xs uppercase text-gray-400">{transcript.language}</span>}
        <button type="button" onClick={onClose} className="rounded px-2 text-gray-300 hover:bg-gray-700" aria-label={t('canvas.transcriptClose')}>×</button>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {!hasSegments && <p className="whitespace-pre-wrap">{transcript.text || t('canvas.transcriptEmpty')}</p>}
        {hasSegments && (
          <ol className="space-y-1">
            {transcript.segments.map(segment => (
              <li key={`${segment.start}-${segment.end}`} className="flex gap-2">
                <span className="shrink-0 font-mono text-xs text-gray-400">{formatDuration(segment.start)}</span>
                <span>{segment.text}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
