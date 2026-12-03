import type { DesktopSettingsKey, DesktopSettingsStatus } from '../services/runtimeConfig';

export const getSecretStorageNotices = (status: DesktopSettingsStatus | null): string[] => {
  const secretStorage = status?.secretStorage;
  if (!secretStorage) {
    return [];
  }
  const notices: string[] = [];
  if (secretStorage.state === 'sessionOnly' && secretStorage.encryptionAvailable !== true) {
    notices.push('Secure key storage is unavailable on this system. New API keys are kept only until you quit the app, and any previously saved key is used again after a restart.');
  }
  if (secretStorage.encryptionAvailable === true && (secretStorage.sessionOnlyKeys ?? []).length > 0) {
    notices.push('Some API keys could not be saved securely and are kept only until you quit the app. Apply them again to retry.');
  }
  if (secretStorage.migrationPending) {
    notices.push('Saved API keys could not be moved to secure storage yet. They will be moved the next time secure storage is available.');
  }
  if ((secretStorage.lockedKeys ?? []).length > 0) {
    notices.push('Saved API keys are locked because secure storage is unavailable. They will load when it is available again.');
  }
  if (secretStorage.storeReadFailed) {
    notices.push('The secure storage file could not be read. Restart the app to retry.');
  }
  if (secretStorage.unreadableKeys.length > 0) {
    notices.push('Some saved API keys could not be unlocked. Re-enter them to keep using them.');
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

export const getFieldStateLabel = (saved: boolean, issue: StoredKeyIssue, required: boolean): string => {
  if (saved) {
    return 'Saved';
  }
  if (issue === 'unreadable') {
    return 'Re-enter';
  }
  if (issue === 'locked') {
    return 'Locked';
  }
  return required ? 'Required' : 'Optional';
};
