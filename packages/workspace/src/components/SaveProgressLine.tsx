import type { SaveProgress } from '../hooks/useSaveProgress';
import { useLocale } from '../localization/LocaleProvider';

export function SaveProgressLine({ progress }: { progress: SaveProgress | null }) {
  const { t } = useLocale();
  return (
    <>
      {progress && (
        <div
          key={progress.runId}
          aria-hidden="true"
          data-testid="save-progress-line"
          data-phase={progress.phase}
          className="save-progress-line pointer-events-none absolute inset-x-0 top-0 z-[60] h-[2px] bg-blue-500"
        />
      )}
      <span role="status" className="sr-only">
        {progress && t(progress.phase === 'saving' ? 'snapshot.saving' : 'common.saved')}
      </span>
    </>
  );
}
