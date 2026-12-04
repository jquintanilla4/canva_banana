import type { DesktopSettingsKey, DesktopSettingsStatus } from '../services/runtimeConfig';
import type { Translate } from '../../../localization/index.mjs';
import { englishMessage } from '../localization/uiMessage';

export const getSecretStorageNotices = (status: DesktopSettingsStatus | null, t: Translate = englishMessage): string[] => {
  const secretStorage = status?.secretStorage;
  if (!secretStorage) {
    return [];
  }
  const notices: string[] = [];
  if (secretStorage.state === 'sessionOnly' && secretStorage.encryptionAvailable !== true) {
    notices.push(t('settings.storageUnavailable'));
  }
  if (secretStorage.encryptionAvailable === true && (secretStorage.sessionOnlyKeys ?? []).length > 0) {
    notices.push(t('settings.storageRetry'));
  }
  if (secretStorage.migrationPending) {
    notices.push(t('settings.storageMigration'));
  }
  if ((secretStorage.lockedKeys ?? []).length > 0) {
    notices.push(t('settings.storageLocked'));
  }
  if (secretStorage.storeReadFailed) {
    notices.push(t('settings.storageReadFailed'));
  }
  if (secretStorage.unreadableKeys.length > 0) {
    notices.push(t('settings.storageUnreadable'));
  }
  return notices;
};

export type StoredKeyIssue = 'unreadable' | 'locked' | null;

export const getStoredKeyIssue = (status: DesktopSettingsStatus | null, key: DesktopSettingsKey): StoredKeyIssue => {
  if (status?.secretStorage?.unreadableKeys.includes(key)) {
    return 'unreadable';
  }
  return status?.secretStorage?.lockedKeys?.includes(key) ? 'locked' : null;
};

export const getFieldStateLabel = (saved: boolean, issue: StoredKeyIssue, required: boolean, t: Translate = englishMessage): string => {
  if (saved) {
    return t('common.saved');
  }
  if (issue === 'unreadable') {
    return t('settings.reenter');
  }
  if (issue === 'locked') {
    return t('settings.locked');
  }
  return t(required ? 'settings.required' : 'settings.optional');
};
