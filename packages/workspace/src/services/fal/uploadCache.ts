import { getFalProxyUrl } from '../secureBackendService';
import { getWorkspaceSignal } from '../workspaceSession';

export const FAL_UPLOAD_CACHE_TTL_MS = 30 * 60 * 1000;
const FAL_UPLOAD_CACHE_MAX_ENTRIES = 200;
const MAX_FULL_HASH_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_SRC_KEY_LENGTH = 512;

export interface UploadProgressSnapshot {
  loaded: number;
  total: number;
  partNumber?: number;
  totalParts?: number;
}

export type UploadStatusSnapshot =
  | { kind: 'waiting' }
  | { kind: 'uploading'; progress?: UploadProgressSnapshot }
  | { kind: 'retrying'; attempt: number; maxAttempts: number; progress?: UploadProgressSnapshot };

interface CachedUploadEntry {
  url: string;
  expiresAt: number;
  size: number;
  representation: string;
}

interface WaiterObserver {
  signal?: AbortSignal;
  onStatus?: (status: UploadStatusSnapshot) => void;
  onFailure?: (error: unknown) => void;
  resolve: (url: string) => void;
  reject: (error: unknown) => void;
  cleanup?: () => void;
}

interface InFlightUpload {
  controller: AbortController;
  waiters: Set<WaiterObserver>;
  latestStatus?: UploadStatusSnapshot;
  size: number;
  representation: string;
  scopeGeneration: number;
  cleanup: () => void;
  extraKeys: string[];
}

export interface DeduplicatedUploadOptions {
  signal?: AbortSignal;
  maxBytes?: number;
  representation?: string;
  sourceObjects?: ReadonlyArray<object | null | undefined>;
  fingerprintKey?: string | null;
  size: number;
  onStatus?: (status: UploadStatusSnapshot) => void;
  onFailure?: (error: unknown) => void;
}

const DEFAULT_REPRESENTATION = 'original';

const createAbortError = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');

const scopedKey = (representation: string, rawKey: string): string => `${representation}\0${rawKey}`;

export const isTrustedFalMediaUrl = (url: string | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:'
      && (parsed.hostname === 'fal.media' || parsed.hostname.endsWith('.fal.media'));
  } catch {
    return false;
  }
};

const hashBytesHex = async (bytes: Uint8Array): Promise<string> => {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash ^= bytes[index];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const computeFileUploadFingerprint = async (file: File): Promise<string | null> => {
  if (file.size > MAX_FULL_HASH_BYTES) {
    return null;
  }
  try {
    const slice = file.slice(0, file.size);
    if (typeof slice.arrayBuffer !== 'function') {
      return null;
    }
    const content = new Uint8Array(await slice.arrayBuffer());
    if (content.byteLength !== file.size) {
      return null;
    }
    const metadata = new TextEncoder().encode(`${file.name}\0${file.type}\0${file.size}\0${file.lastModified}\0`);
    const combined = new Uint8Array(metadata.byteLength + content.byteLength);
    combined.set(metadata, 0);
    combined.set(content, metadata.byteLength);
    return `sha256:${file.size}:${await hashBytesHex(combined)}`;
  } catch {
    return null;
  }
};

export const getImageElementCacheKey = (image: HTMLImageElement): string | null => {
  const src = image.currentSrc || image.src;
  if (!src || src.startsWith('data:') || src.length > MAX_IMAGE_SRC_KEY_LENGTH) {
    return null;
  }
  return `img:${src}`;
};

class FalUploadCache {
  private completedByObject = new WeakMap<object, Map<string, CachedUploadEntry>>();
  private completedByKey = new Map<string, CachedUploadEntry>();
  private inFlightByObject = new WeakMap<object, Map<string, InFlightUpload>>();
  private inFlightByKey = new Map<string, InFlightUpload>();
  private sessionSignal: AbortSignal | undefined;
  private detachSessionAbort: (() => void) | undefined;
  private proxyUrl: string | undefined;
  private scopeGeneration = 0;
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private ensureCurrentScope(): void {
    const activeSignal = getWorkspaceSignal();
    const activeProxyUrl = getFalProxyUrl();
    if (this.sessionSignal !== activeSignal || this.proxyUrl !== activeProxyUrl || activeSignal?.aborted) {
      this.clear();
      this.detachSessionAbort?.();
      this.detachSessionAbort = undefined;
      this.sessionSignal = activeSignal;
      this.proxyUrl = activeProxyUrl;
      if (activeSignal && !activeSignal.aborted) {
        const onAbort = () => this.clear();
        activeSignal.addEventListener('abort', onAbort, { once: true });
        this.detachSessionAbort = () => activeSignal.removeEventListener('abort', onAbort);
      }
    }
  }

  private isWithinLimit(size: number, maxBytes?: number): boolean {
    return maxBytes === undefined || size <= maxBytes;
  }

  private writeCompleted(
    entry: CachedUploadEntry,
    sourceObjects: ReadonlyArray<object | null | undefined>,
    fingerprintKey?: string | null,
  ): void {
    for (const obj of sourceObjects) {
      if (!obj) continue;
      let buckets = this.completedByObject.get(obj);
      if (!buckets) {
        buckets = new Map();
        this.completedByObject.set(obj, buckets);
      }
      buckets.set(entry.representation, entry);
    }
    if (fingerprintKey) {
      const key = scopedKey(entry.representation, fingerprintKey);
      this.completedByKey.delete(key);
      this.completedByKey.set(key, entry);
      while (this.completedByKey.size > FAL_UPLOAD_CACHE_MAX_ENTRIES) {
        const oldestKey = this.completedByKey.keys().next().value;
        if (oldestKey === undefined) break;
        this.completedByKey.delete(oldestKey);
      }
    }
  }

  private lookupCompleted(
    sourceObjects: ReadonlyArray<object | null | undefined>,
    fingerprintKey: string | null | undefined,
    representation: string,
    maxBytes?: number,
  ): string | undefined {
    const now = this.now();
    for (const obj of sourceObjects) {
      if (!obj) continue;
      const buckets = this.completedByObject.get(obj);
      const entry = buckets?.get(representation);
      if (!entry) continue;
      if (entry.expiresAt <= now) {
        buckets?.delete(representation);
        continue;
      }
      if (this.isWithinLimit(entry.size, maxBytes)) {
        return entry.url;
      }
    }
    if (fingerprintKey) {
      const key = scopedKey(representation, fingerprintKey);
      const entry = this.completedByKey.get(key);
      if (entry) {
        if (entry.expiresAt <= now) {
          this.completedByKey.delete(key);
        } else if (this.isWithinLimit(entry.size, maxBytes)) {
          this.completedByKey.delete(key);
          this.completedByKey.set(key, entry);
          return entry.url;
        }
      }
    }
    return undefined;
  }

  private lookupInFlight(
    sourceObjects: ReadonlyArray<object | null | undefined>,
    fingerprintKey: string | null | undefined,
    representation: string,
    maxBytes?: number,
  ): InFlightUpload | undefined {
    for (const obj of sourceObjects) {
      if (!obj) continue;
      const pending = this.inFlightByObject.get(obj)?.get(representation);
      if (pending && !pending.controller.signal.aborted && this.isWithinLimit(pending.size, maxBytes)) {
        return pending;
      }
    }
    if (fingerprintKey) {
      const key = scopedKey(representation, fingerprintKey);
      const pending = this.inFlightByKey.get(key);
      if (pending && !pending.controller.signal.aborted && this.isWithinLimit(pending.size, maxBytes)) {
        return pending;
      }
    }
    return undefined;
  }

  getScopeGeneration(): number {
    this.ensureCurrentScope();
    return this.scopeGeneration;
  }

  seed(
    source: object,
    url: string,
    options: {
      element?: HTMLImageElement | null;
      size?: number;
      ttlMs?: number;
      representation?: string;
      expectedScopeGeneration?: number;
    } = {},
  ): void {
    this.ensureCurrentScope();
    if (options.expectedScopeGeneration !== undefined && this.scopeGeneration !== options.expectedScopeGeneration) {
      return;
    }
    if (!isTrustedFalMediaUrl(url)) return;
    const representation = options.representation ?? DEFAULT_REPRESENTATION;
    const entry: CachedUploadEntry = {
      url,
      expiresAt: this.now() + (options.ttlMs ?? FAL_UPLOAD_CACHE_TTL_MS),
      size: options.size ?? (source instanceof Blob ? source.size : 0),
      representation,
    };
    const targets: Array<object | null | undefined> = [source, options.element];
    const imageKey = options.element ? getImageElementCacheKey(options.element) : null;
    this.writeCompleted(entry, targets, imageKey);
  }

  hasKeyedEntries(): boolean {
    this.ensureCurrentScope();
    return this.completedByKey.size > 0 || this.inFlightByKey.size > 0;
  }

  registerDeferredFingerprint(
    source: object,
    fingerprintPromise: Promise<string | null>,
    size: number,
    representation = DEFAULT_REPRESENTATION,
  ): void {
    this.ensureCurrentScope();
    const generation = this.scopeGeneration;
    void fingerprintPromise.then(fingerprintKey => {
      if (!fingerprintKey || this.scopeGeneration !== generation || this.sessionSignal?.aborted) {
        return;
      }
      const key = scopedKey(representation, fingerprintKey);
      const inFlight = this.inFlightByObject.get(source)?.get(representation);
      if (inFlight && inFlight.scopeGeneration === generation && !inFlight.controller.signal.aborted) {
        if (!this.inFlightByKey.has(key)) {
          this.inFlightByKey.set(key, inFlight);
          inFlight.extraKeys.push(key);
        }
        return;
      }
      const completed = this.completedByObject.get(source)?.get(representation);
      if (completed && completed.expiresAt > this.now()) {
        this.writeCompleted({ ...completed, size: completed.size || size }, [], fingerprintKey);
      }
    });
  }

  lookup(
    sourceObjects: ReadonlyArray<object | null | undefined>,
    fingerprintKey: string | null | undefined,
    maxBytes?: number,
    representation = DEFAULT_REPRESENTATION,
  ): string | undefined {
    this.ensureCurrentScope();
    return this.lookupCompleted(sourceObjects, fingerprintKey, representation, maxBytes);
  }

  runDeduplicated(
    options: DeduplicatedUploadOptions,
    execute: (context: {
      signal: AbortSignal;
      emitStatus: (status: UploadStatusSnapshot) => void;
      notifyFailure: (error: unknown) => void;
    }) => Promise<string>,
  ): Promise<string> {
    this.ensureCurrentScope();
    const {
      signal,
      maxBytes,
      representation = DEFAULT_REPRESENTATION,
      sourceObjects = [],
      fingerprintKey,
      size,
      onStatus,
      onFailure,
    } = options;
    if (signal?.aborted) {
      return Promise.reject(createAbortError(signal));
    }

    const cachedUrl = this.lookupCompleted(sourceObjects, fingerprintKey, representation, maxBytes);
    if (cachedUrl) {
      return Promise.resolve(cachedUrl);
    }

    const existing = this.lookupInFlight(sourceObjects, fingerprintKey, representation, maxBytes);
    if (existing) {
      return this.attachWaiter(existing, signal, onStatus, onFailure);
    }

    const generation = this.scopeGeneration;
    const controller = new AbortController();
    const workspaceSignal = getWorkspaceSignal();
    const primaryScopedKey = fingerprintKey ? scopedKey(representation, fingerprintKey) : undefined;
    let cleanedUp = false;

    const flight: InFlightUpload = {
      controller,
      waiters: new Set(),
      size,
      representation,
      scopeGeneration: generation,
      extraKeys: [],
      cleanup: () => {
        if (cleanedUp) return;
        cleanedUp = true;
        workspaceSignal?.removeEventListener('abort', onWorkspaceAbort);
        if (this.scopeGeneration !== generation) return;
        for (const obj of sourceObjects) {
          if (!obj) continue;
          const buckets = this.inFlightByObject.get(obj);
          if (buckets?.get(representation) === flight) {
            buckets.delete(representation);
          }
        }
        if (primaryScopedKey && this.inFlightByKey.get(primaryScopedKey) === flight) {
          this.inFlightByKey.delete(primaryScopedKey);
        }
        for (const extraKey of flight.extraKeys) {
          if (this.inFlightByKey.get(extraKey) === flight) {
            this.inFlightByKey.delete(extraKey);
          }
        }
      },
    };

    const onWorkspaceAbort = () => {
      flight.cleanup();
      controller.abort(workspaceSignal ? createAbortError(workspaceSignal) : undefined);
    };
    workspaceSignal?.addEventListener('abort', onWorkspaceAbort, { once: true });

    for (const obj of sourceObjects) {
      if (!obj) continue;
      let buckets = this.inFlightByObject.get(obj);
      if (!buckets) {
        buckets = new Map();
        this.inFlightByObject.set(obj, buckets);
      }
      buckets.set(representation, flight);
    }
    if (primaryScopedKey) {
      this.inFlightByKey.set(primaryScopedKey, flight);
    }

    const waiterPromise = this.attachWaiter(flight, signal, onStatus, onFailure);

    const emitStatus = (status: UploadStatusSnapshot) => {
      if (controller.signal.aborted) return;
      flight.latestStatus = status;
      for (const waiter of flight.waiters) {
        if (!waiter.signal?.aborted) {
          try {
            waiter.onStatus?.(status);
          } catch {
          }
        }
      }
    };

    const notifyFailure = (error: unknown) => {
      for (const waiter of [...flight.waiters]) {
        if (!waiter.signal?.aborted) {
          try {
            waiter.onFailure?.(error);
          } catch {
          }
        }
      }
    };

    void execute({ signal: controller.signal, emitStatus, notifyFailure }).then(
      url => {
        flight.cleanup();
        if (this.scopeGeneration === generation && !controller.signal.aborted && !workspaceSignal?.aborted) {
          const entry: CachedUploadEntry = {
            url,
            expiresAt: this.now() + FAL_UPLOAD_CACHE_TTL_MS,
            size,
            representation,
          };
          this.writeCompleted(entry, sourceObjects, fingerprintKey);
          for (const extraKey of flight.extraKeys) {
            this.completedByKey.delete(extraKey);
            this.completedByKey.set(extraKey, entry);
          }
        }
        for (const waiter of [...flight.waiters]) {
          waiter.cleanup?.();
          flight.waiters.delete(waiter);
          if (waiter.signal?.aborted) {
            waiter.reject(createAbortError(waiter.signal));
          } else {
            waiter.resolve(url);
          }
        }
      },
      error => {
        flight.cleanup();
        for (const waiter of [...flight.waiters]) {
          waiter.cleanup?.();
          flight.waiters.delete(waiter);
          if (waiter.signal?.aborted) {
            waiter.reject(createAbortError(waiter.signal));
          } else {
            waiter.reject(error);
          }
        }
      },
    );

    return waiterPromise;
  }

  private attachWaiter(
    flight: InFlightUpload,
    signal: AbortSignal | undefined,
    onStatus: ((status: UploadStatusSnapshot) => void) | undefined,
    onFailure?: (error: unknown) => void,
  ): Promise<string> {
    if (signal?.aborted) {
      return Promise.reject(createAbortError(signal));
    }
    if (flight.latestStatus) {
      try {
        onStatus?.(flight.latestStatus);
      } catch {
      }
    }
    return new Promise<string>((resolve, reject) => {
      const waiter: WaiterObserver = { signal, onStatus, onFailure, resolve, reject };
      if (signal) {
        const onAbort = () => {
          flight.waiters.delete(waiter);
          if (flight.waiters.size === 0 && !flight.controller.signal.aborted) {
            flight.cleanup();
            flight.controller.abort(createAbortError(signal));
          }
          reject(createAbortError(signal));
        };
        waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
        signal.addEventListener('abort', onAbort, { once: true });
      }
      flight.waiters.add(waiter);
    });
  }

  clear(): void {
    this.scopeGeneration += 1;
    this.completedByObject = new WeakMap();
    this.completedByKey.clear();
    this.inFlightByObject = new WeakMap();
    this.inFlightByKey.clear();
  }
}

let sharedCache = new FalUploadCache();

export const getFalUploadCache = (): FalUploadCache => sharedCache;

export const seedFalUploadedUrl = (
  source: object | null | undefined,
  url: string | undefined,
  options: {
    element?: HTMLImageElement | null;
    size?: number;
    ttlMs?: number;
    representation?: string;
    expectedScopeGeneration?: number;
  } = {},
): void => {
  if (!source || !url) return;
  sharedCache.seed(source, url, options);
};

export const resetFalUploadCacheForTests = (now?: () => number): void => {
  sharedCache = new FalUploadCache(now);
};
