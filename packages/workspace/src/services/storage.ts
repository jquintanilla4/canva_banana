import { listBackupSessions } from './backupService';
import { hasBrowserTemporaryStorage, manageBrowserTemporaryFiles } from './browserSnapshotWorkingSource';
import { clearPreviews, previewBytes } from './previewMemory';
import { getDesktopBridge } from './runtimeConfig';

export type StorageAction = 'inspect' | 'clear_cache' | 'clean_temporary';
export type StorageCategory = 'code' | 'http' | 'gpu' | 'backups' | 'temporary' | 'other';
export interface DesktopStorageResult {
  sizes: Record<StorageCategory, number>;
  failed: boolean;
}

export interface StorageReport {
  platform: 'desktop' | 'web';
  diskBytes: Partial<Record<StorageCategory, number | null>>;
  totalBytes: number;
  cacheBytes: number;
  failed: boolean;
}

export const cleanBrowserStorageAtStartup = () => {
  void manageBrowserTemporaryFiles(true);
};

const browserUsage = async () => {
  try {
    return (await navigator.storage?.estimate?.())?.usage;
  } catch {
    return undefined;
  }
};

export const manageStorage = async (action: StorageAction): Promise<StorageReport> => {
  const desktop = getDesktopBridge()?.manageStorage;
  if (desktop) {
    const canManageOpfs = hasBrowserTemporaryStorage();
    const browserTemp = canManageOpfs && action === 'clean_temporary'
      ? await manageBrowserTemporaryFiles(true)
      : undefined;
    const [{ sizes, failed }, inspectedTemp] = await Promise.all([
      desktop(action),
      canManageOpfs && action !== 'clean_temporary' ? manageBrowserTemporaryFiles(false) : Promise.resolve(browserTemp),
    ]);
    const opfsBytes = inspectedTemp?.bytes ?? 0;
    const adjustedSizes = opfsBytes > 0
      ? { ...sizes, temporary: sizes.temporary + opfsBytes, other: Math.max(0, sizes.other - opfsBytes) }
      : sizes;
    return {
      platform: 'desktop',
      diskBytes: adjustedSizes,
      failed: failed || Boolean(inspectedTemp?.failed),
      cacheBytes: adjustedSizes.code + adjustedSizes.http + adjustedSizes.gpu,
      totalBytes: Object.values(adjustedSizes).reduce((total, size) => total + size, 0),
    };
  }
  if (action === 'clear_cache') clearPreviews();
  const [sessions, temporary] = await Promise.all([
    listBackupSessions().catch(() => null),
    manageBrowserTemporaryFiles(action === 'clean_temporary'),
  ]);
  const backups = sessions?.reduce((sum, backup) => sum + backup.size, 0) ?? null;
  const known = (backups ?? 0) + (temporary.bytes ?? 0);
  const usage = await browserUsage();
  const other = usage !== undefined && usage >= known && backups !== null && temporary.bytes !== null ? usage - known : null;
  return {
    platform: 'web', diskBytes: { backups, temporary: temporary.bytes, other },
    totalBytes: known + (other ?? 0), cacheBytes: previewBytes(), failed: temporary.failed,
  };
};
