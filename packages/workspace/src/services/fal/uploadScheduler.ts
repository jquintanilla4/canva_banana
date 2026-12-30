import { getWorkspaceSignal } from '../workspaceSession';

export const LARGE_UPLOAD_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_UPLOAD_CONCURRENCY = 3;
export const SLOW_UPLOAD_THROUGHPUT_BYTES_PER_SEC = 250 * 1024;
export const FAST_UPLOAD_THROUGHPUT_BYTES_PER_SEC = 750 * 1024;
const RECOVERY_SUCCESS_STREAK = 2;
const THROUGHPUT_SAMPLE_MIN_BYTES = 32 * 1024;
const THROUGHPUT_EWMA_PREVIOUS_WEIGHT = 0.65;

interface QueuedUploadWaiter {
  isLarge: boolean;
  grant: () => void;
  cleanup?: () => void;
}

export interface AcquireUploadSlotOptions {
  signal?: AbortSignal;
  onWait?: () => void;
}

const createAbortError = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');

export class FalUploadScheduler {
  private activeSmall = 0;
  private activeLarge = 0;
  private targetSmallConcurrency = DEFAULT_MAX_UPLOAD_CONCURRENCY;
  private ewmaBytesPerSec: number | null = null;
  private healthyStreak = 0;
  private waiters: QueuedUploadWaiter[] = [];

  private canStart(isLarge: boolean): boolean {
    if (isLarge) {
      return this.activeLarge === 0 && this.activeSmall === 0;
    }
    return this.activeLarge === 0 && this.activeSmall < this.targetSmallConcurrency;
  }

  private createRelease(isLarge: boolean): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (isLarge) {
        this.activeLarge = Math.max(0, this.activeLarge - 1);
      } else {
        this.activeSmall = Math.max(0, this.activeSmall - 1);
      }
      this.drain();
    };
  }

  private drain(): void {
    let index = 0;
    while (index < this.waiters.length) {
      const waiter = this.waiters[index];
      if (!this.canStart(waiter.isLarge)) {
        if (waiter.isLarge && this.activeLarge === 0 && this.activeSmall > 0) {
          return;
        }
        index += 1;
        continue;
      }
      this.waiters.splice(index, 1);
      waiter.cleanup?.();
      if (waiter.isLarge) {
        this.activeLarge += 1;
      } else {
        this.activeSmall += 1;
      }
      waiter.grant();
    }
  }

  tryAcquireSync(bytes: number, signal?: AbortSignal): (() => void) | null {
    if (signal?.aborted) {
      throw createAbortError(signal);
    }
    const isLarge = bytes >= LARGE_UPLOAD_BYTES;
    const hasPendingLarge = this.waiters.some(waiter => waiter.isLarge);
    if (this.canStart(isLarge) && (isLarge || !hasPendingLarge)) {
      if (isLarge) {
        this.activeLarge += 1;
      } else {
        this.activeSmall += 1;
      }
      return this.createRelease(isLarge);
    }
    return null;
  }

  acquire(bytes: number, options: AcquireUploadSlotOptions = {}): Promise<() => void> {
    const { signal, onWait } = options;
    if (signal?.aborted) {
      return Promise.reject(createAbortError(signal));
    }
    const immediate = this.tryAcquireSync(bytes, signal);
    if (immediate) {
      return Promise.resolve(immediate);
    }
    const isLarge = bytes >= LARGE_UPLOAD_BYTES;

    onWait?.();
    return new Promise<() => void>((resolve, reject) => {
      const waiter: QueuedUploadWaiter = {
        isLarge,
        grant: () => resolve(this.createRelease(isLarge)),
      };
      if (signal) {
        const onAbort = () => {
          const idx = this.waiters.indexOf(waiter);
          if (idx !== -1) {
            this.waiters.splice(idx, 1);
          }
          reject(createAbortError(signal));
          this.drain();
        };
        waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
        signal.addEventListener('abort', onAbort, { once: true });
      }
      this.waiters.push(waiter);
    });
  }

  recordSuccess(bytes: number, durationMs: number): void {
    if (bytes >= THROUGHPUT_SAMPLE_MIN_BYTES && durationMs > 0) {
      const sampleBytesPerSec = bytes / (durationMs / 1000);
      this.ewmaBytesPerSec = this.ewmaBytesPerSec === null
        ? sampleBytesPerSec
        : this.ewmaBytesPerSec * THROUGHPUT_EWMA_PREVIOUS_WEIGHT
          + sampleBytesPerSec * (1 - THROUGHPUT_EWMA_PREVIOUS_WEIGHT);

      if (this.ewmaBytesPerSec < SLOW_UPLOAD_THROUGHPUT_BYTES_PER_SEC) {
        this.targetSmallConcurrency = 1;
        this.healthyStreak = 0;
      } else if (this.ewmaBytesPerSec >= FAST_UPLOAD_THROUGHPUT_BYTES_PER_SEC) {
        this.healthyStreak += 1;
        if (this.healthyStreak >= RECOVERY_SUCCESS_STREAK && this.targetSmallConcurrency < DEFAULT_MAX_UPLOAD_CONCURRENCY) {
          this.targetSmallConcurrency += 1;
          this.healthyStreak = 0;
        }
      } else {
        this.healthyStreak += 1;
        if (this.healthyStreak >= RECOVERY_SUCCESS_STREAK && this.targetSmallConcurrency < 2) {
          this.targetSmallConcurrency = 2;
          this.healthyStreak = 0;
        }
      }
    }
    this.drain();
  }

  recordTransientFailure(): void {
    this.targetSmallConcurrency = 1;
    this.healthyStreak = 0;
  }

  getEffectiveConcurrency(): number {
    return this.targetSmallConcurrency;
  }

  getObservedBytesPerSec(): number | null {
    return this.ewmaBytesPerSec;
  }

  reset(): void {
    this.activeSmall = 0;
    this.activeLarge = 0;
    this.targetSmallConcurrency = DEFAULT_MAX_UPLOAD_CONCURRENCY;
    this.ewmaBytesPerSec = null;
    this.healthyStreak = 0;
    for (const waiter of this.waiters) {
      waiter.cleanup?.();
    }
    this.waiters = [];
  }
}

let sessionSignal: AbortSignal | undefined;
let sharedScheduler = new FalUploadScheduler();

export const getFalUploadScheduler = (): FalUploadScheduler => {
  const activeSignal = getWorkspaceSignal();
  if (sessionSignal !== activeSignal) {
    sessionSignal = activeSignal;
    sharedScheduler = new FalUploadScheduler();
  }
  return sharedScheduler;
};

export const resetFalUploadSchedulerForTests = (): void => {
  sessionSignal = getWorkspaceSignal();
  sharedScheduler = new FalUploadScheduler();
};
