import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileMenu } from '../FileMenu';

describe('FileMenu', () => {
  afterEach(() => {
    cleanup();
  });

  it('sizes the menu to its content instead of keeping a width floor', () => {
    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    const menu = screen.getByRole('menu');
    const zoomToggle = screen.getByRole('menuitemcheckbox', { name: /hide zoom level/i });

    expect(menu.classList.contains('inline-flex')).toBe(true);
    expect(menu.classList.contains('absolute')).toBe(true);
    expect(menu.classList.contains('flex-col')).toBe(true);
    expect(menu.classList.contains('max-w-[calc(100vw-2rem)]')).toBe(true);
    expect(menu.classList.contains('min-w-44')).toBe(false);
    expect(menu.classList.contains('w-44')).toBe(false);
    expect(menu.classList.contains('w-fit')).toBe(false);
    expect(menu.classList.contains('w-max')).toBe(false);
    expect(zoomToggle.classList.contains('w-full')).toBe(false);
  });

  it('shows the zoom level toggle with the active label', () => {
    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    const zoomToggle = screen.getByRole('menuitemcheckbox', { name: /hide zoom level/i });

    expect(zoomToggle.getAttribute('aria-checked')).toBe('true');
    expect(zoomToggle.textContent).toContain('On');
  });

  it('fires the zoom toggle callback and swaps the menu copy when hidden', () => {
    const handleToggleZoomLevelBadge = vi.fn();

    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge={false}
        onToggleZoomLevelBadge={handleToggleZoomLevelBadge}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    const zoomToggle = screen.getByRole('menuitemcheckbox', { name: /display zoom level/i });

    fireEvent.click(zoomToggle);

    expect(handleToggleZoomLevelBadge).toHaveBeenCalledTimes(1);
    expect(zoomToggle.getAttribute('aria-checked')).toBe('false');
    expect(zoomToggle.textContent).toContain('Off');
  });

  it('shows and toggles trackpad mode in the browser menu', () => {
    const handleToggleTrackpadMode = vi.fn();

    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode
        onToggleTrackpadMode={handleToggleTrackpadMode}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    const trackpadToggle = screen.getByRole('menuitemcheckbox', { name: /trackpad mode/i });

    fireEvent.click(trackpadToggle);

    expect(trackpadToggle.getAttribute('aria-checked')).toBe('true');
    expect(trackpadToggle.textContent).toContain('On');
    expect(handleToggleTrackpadMode).toHaveBeenCalledTimes(1);
  });

  it('opens Jimeng Canvas setup from the menu', () => {
    const handleOpenJimengCanvasSetup = vi.fn();

    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={handleOpenJimengCanvasSetup}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('menuitem', { name: /jimeng canvas setup/i }));

    expect(handleOpenJimengCanvasSetup).toHaveBeenCalledTimes(1);
  });

  it('opens manage keys when a desktop handler is provided', () => {
    const handleOpenDesktopSettings = vi.fn();

    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenDesktopSettings={handleOpenDesktopSettings}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('menuitem', { name: /manage keys/i }));

    expect(handleOpenDesktopSettings).toHaveBeenCalledTimes(1);
  });

  it('shows and toggles Sound Captions in the browser menu', () => {
    const handleToggleSoundCaptions = vi.fn();
    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={vi.fn()}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={handleToggleSoundCaptions}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );

    const toggle = screen.getByRole('menuitemcheckbox', { name: /sound captions/i });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.textContent).toContain('Off');
    fireEvent.click(toggle);
    expect(handleToggleSoundCaptions).toHaveBeenCalledTimes(1);
  });

  it('closes the snapshot from the menu and shows a shortcut only where it works', () => {
    const onCloseSnapshot = vi.fn();
    render(
      <FileMenu
        isOpen
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onImportSnapshot={vi.fn()}
        onSaveSnapshot={vi.fn()}
        onExportSnapshot={vi.fn()}
        onCloseSnapshot={onCloseSnapshot}
        shortcuts={{ import: true, save: true, export: true, close: false }}
        onOpenBackups={vi.fn()}
        autosaveEnabled
        onToggleAutosave={vi.fn()}
        showZoomLevelBadge
        onToggleZoomLevelBadge={vi.fn()}
        trackpadMode={false}
        onToggleTrackpadMode={vi.fn()}
        soundCaptions={false}
        onToggleSoundCaptions={vi.fn()}
        onOpenDebugLog={vi.fn()}
        onOpenJimengCanvasSetup={vi.fn()}
        onOpenStorage={vi.fn()}
        onOpenAbout={vi.fn()}
      />
    );
    const closeItem = screen.getByRole('menuitem', { name: 'Close Snapshot' });
    fireEvent.click(closeItem);
    expect(onCloseSnapshot).toHaveBeenCalledOnce();
    expect(closeItem.getAttribute('aria-keyshortcuts')).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Import Snapshot' }).getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+O$/);
  });
});
