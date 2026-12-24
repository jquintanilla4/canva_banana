import { StorageDialog } from '../StorageDialog';
import { AboutDialog } from '../AboutDialog';
import { ImageExportDialog } from '../ImageExportDialog';
import type { SvgDownloadFormat } from '../../services/imageOperations';
import React from 'react';
import { BackupsModal } from '../BackupsModal';
import { DesktopSettingsModal } from '../DesktopSettingsModal';
import { DesktopAppIconModal } from '../DesktopAppIconModal';
import { DebugLogPanel } from '../DebugLogPanel';
import { clearDebugLogs, type getDebugLogs } from '../../services/debugLog';
import { useBackupsManager } from '../../hooks/useBackupsManager';
import type { BackupSessionSummary } from '../../services/backupService';
import type { SnapshotByteSource } from '../../services/snapshotService';
import type { DesktopSettingsStatus } from '../../services/runtimeConfig';
import type { DebugLogView } from '../../hooks/useDebugLogState';

type AppModalsProps = {
  isStorageOpen: boolean;
  setIsStorageOpen: (open: boolean) => void;
  openBackups: () => void;
  openStorage: () => void;
  isAboutOpen: boolean;
  closeAbout: () => void;
  isImageExportOpen: boolean;
  resolveSvgExportFormat: (format: SvgDownloadFormat | null) => void;
  isBackupsOpen: boolean;
  setIsBackupsOpen: (open: boolean) => void;
  importSnapshotFromFile: (file: SnapshotByteSource, backup: BackupSessionSummary) => Promise<boolean | void>;
  isDesktopSettingsOpen: boolean;
  setIsDesktopSettingsOpen: (open: boolean) => void;
  desktopSettingsStatus: DesktopSettingsStatus | null;
  setDesktopSettingsStatus: (status: DesktopSettingsStatus | null) => void;
  desktopSettingsMode: 'onboarding' | 'manage';
  hasDesktopAppIconBridge: boolean;
  isDesktopAppIconOpen: boolean;
  setIsDesktopAppIconOpen: (open: boolean) => void;
  isDebugLogOpen: boolean;
  debugLogEntries: ReturnType<typeof getDebugLogs>;
  debugLogView: DebugLogView;
  closeDebugLogPanel: () => void;
  copyLastEntry: () => void;
};

// Blocking dialogs that only render while open. The backups list state lives here:
// nothing outside the modal reads it, and it only refreshes while the modal is open.
export function AppModals({
  isStorageOpen, setIsStorageOpen, openBackups, openStorage,
  isAboutOpen,
  closeAbout,
  isImageExportOpen, resolveSvgExportFormat,
  isBackupsOpen,
  setIsBackupsOpen,
  importSnapshotFromFile,
  isDesktopSettingsOpen,
  setIsDesktopSettingsOpen,
  desktopSettingsStatus,
  setDesktopSettingsStatus,
  desktopSettingsMode,
  hasDesktopAppIconBridge,
  isDesktopAppIconOpen,
  setIsDesktopAppIconOpen,
  isDebugLogOpen,
  debugLogEntries,
  debugLogView,
  closeDebugLogPanel,
  copyLastEntry,
}: AppModalsProps) {
  const {
    backupSessions,
    isBackupsLoading,
    isRestoringBackup,
    closeBackupsModal,
    handleRestoreBackup,
    handleDeleteBackups, isDeletingBackup, backupError,
  } = useBackupsManager({
    isBackupsOpen,
    setIsBackupsOpen,
    importSnapshotFromFile,
  });

  return (
    <>
      {isStorageOpen && <StorageDialog onClose={() => setIsStorageOpen(false)} openBackups={openBackups} />}
      {isAboutOpen && <AboutDialog onClose={closeAbout} />}
      {isImageExportOpen && <ImageExportDialog onResolve={resolveSvgExportFormat} />}
      <BackupsModal
        isOpen={isBackupsOpen}
        isLoading={isBackupsLoading}
        isRestoring={isRestoringBackup}
        sessions={backupSessions}
        onClose={closeBackupsModal}
        onBack={openStorage}
        onRestore={handleRestoreBackup}
        onDelete={handleDeleteBackups}
        isDeleting={isDeletingBackup}
        backupError={backupError}
      />
      <DesktopSettingsModal
        isOpen={isDesktopSettingsOpen}
        onClose={() => setIsDesktopSettingsOpen(false)}
        initialStatus={desktopSettingsStatus}
        onStatusChange={setDesktopSettingsStatus}
        mode={desktopSettingsMode}
      />
      {hasDesktopAppIconBridge && (
        <DesktopAppIconModal
          isOpen={isDesktopAppIconOpen}
          onClose={() => setIsDesktopAppIconOpen(false)}
        />
      )}
      {isDebugLogOpen && (
        <DebugLogPanel
          key={debugLogView.revision}
          entries={debugLogEntries}
          initialSearch={debugLogView.search}
          initialMediaOnly={debugLogView.mediaOnly}
          onClose={closeDebugLogPanel}
          onClear={clearDebugLogs}
          onCopy={copyLastEntry}
        />
      )}
    </>
  );
}
