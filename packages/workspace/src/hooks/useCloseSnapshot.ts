import { useCallback, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { UiMessage } from '../localization/uiMessage';
import type { CanvasGuardOptions } from './useCanvasLoadGuard';
import { useSingleFlight } from './useSingleFlight';
import type { SafetyBackupOutcome, SnapshotCloseOptions, SnapshotCloseOutcome } from './useSnapshotIO';

const COPY_NOTICE_MS = 5000;
const HELD_KEY_MS = 1000;

type CloseSnapshotArgs = {
  isBlocked: boolean;
  closeSnapshot: (options?: SnapshotCloseOptions) => Promise<SnapshotCloseOutcome>;
  protectCanvas: (isCurrent: () => boolean, keepIds?: readonly string[], options?: CanvasGuardOptions) => Promise<boolean>;
  closeFileMenu: () => void;
  flushEditors: () => void;
  endEditSessions: () => void;
  showToast: (message: UiMessage, durationMs?: number) => void;
};

const describeOutcome = (outcome: SnapshotCloseOutcome, safetyCopy: SafetyBackupOutcome | undefined): UiMessage | null => {
  switch (outcome.status) {
    case 'closed': return { key: safetyCopy === 'saved' ? 'snapshot.closedWithCopy' : 'snapshot.closed' };
    case 'nothing_open': return { key: 'snapshot.nothingOpen' };
    case 'exporting': return { key: 'snapshot.closeWhileExporting' };
    default: return null;
  }
};

export function useCloseSnapshot(args: CloseSnapshotArgs) {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const closedAt = useRef(Number.NEGATIVE_INFINITY);
  const closeCanvas = useCallback(async (options?: SnapshotCloseOptions): Promise<SnapshotCloseOutcome> => {
    const outcome = await latest.current.closeSnapshot(options);
    if (outcome.status === 'closed') latest.current.endEditSessions();
    return outcome;
  }, []);
  const handleCloseSnapshot = useSingleFlight(async () => {
    if (latest.current.isBlocked) return;
    latest.current.closeFileMenu();
    flushSync(latest.current.flushEditors);
    let safetyCopy: SafetyBackupOutcome | undefined;
    const outcome = await closeCanvas({
      beforeActivate: isCurrent => latest.current.protectCanvas(isCurrent, [], {
        intent: 'close',
        onSafetyCopy: copied => { safetyCopy = copied; },
      }),
    });
    if (outcome.status === 'nothing_open' && performance.now() - closedAt.current < HELD_KEY_MS) {
      closedAt.current = performance.now();
      return;
    }
    if (outcome.status === 'closed') closedAt.current = performance.now();
    const message = describeOutcome(outcome, safetyCopy);
    if (message) latest.current.showToast(message, safetyCopy === 'saved' ? COPY_NOTICE_MS : undefined);
  });
  return { handleCloseSnapshot, closeCanvas };
}
