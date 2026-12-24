import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageDialog } from '../StorageDialog';
import { registerPreviewCache } from '../../services/previewMemory';

afterEach(() => {
  cleanup();
  delete window.canvaBananaDesktop;
  vi.restoreAllMocks();
});

describe('Storage', () => {
  it('refreshes the table, totals and buttons after each operation and links to Backups', async () => {
    const mb = 1024 * 1024;
    const sizes = { code: 287 * mb, http: 246 * mb, gpu: 9 * mb, backups: 38 * mb, temporary: mb, other: 100 };
    const manageStorage = vi.fn(async (action: string) => {
      if (action === 'clear_cache') sizes.code = sizes.http = sizes.gpu = 0;
      if (action === 'clean_temporary') sizes.temporary = 0;
      return { sizes: { ...sizes }, failed: false };
    });
    window.canvaBananaDesktop = { manageStorage };
    const openBackups = vi.fn();
    render(<StorageDialog onClose={vi.fn()} openBackups={openBackups} />);
    await screen.findByText('581.0 MB');
    expect(screen.getByText('542.0 MB')).toBeTruthy();
    expect(screen.getAllByText('Keep')).toHaveLength(2);
    const clear = screen.getByRole('button', { name: 'Clear cache' });
    expect(clear.closest('tr')?.textContent).toContain('542.0 MB');
    expect(screen.getByRole('button', { name: 'Manage backups' }).closest('tr')?.textContent).toContain('38.0 MB');
    expect(screen.getByRole('button', { name: 'Clean up' }).closest('tr')?.textContent).toContain('1.0 MB');
    fireEvent.click(clear);
    await screen.findByText('39.0 MB');
    expect(clear.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clean up' }));
    await screen.findByText(/Removed unused/);
    expect(screen.getAllByText('38.0 MB')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Manage backups' }));
    expect(openBackups).toHaveBeenCalledOnce();
    expect(manageStorage.mock.calls.flat()).toEqual(['inspect', 'clear_cache', 'clean_temporary']);
  });

  it('keeps preview memory separate on the web and releases it through Clear cache', async () => {
    let bytes = 4096;
    const remove = registerPreviewCache({ bytes: () => bytes, clear: () => { bytes = 0; } });
    try {
      render(<StorageDialog onClose={vi.fn()} openBackups={vi.fn()} />);
      await screen.findByText('4.0 KB');
      expect(screen.queryByText('HTTP cache')).toBeNull();
      expect(screen.getByText('Preview cache (RAM)')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Clear cache' }));
      await screen.findByText(/Cache cleared/);
      expect(bytes).toBe(0);
    } finally {
      remove();
    }
  });

  it('reclassifies and cleans orphaned OPFS trim temp files on desktop without double counting', async () => {
    const kb = 1024;
    const orphanName = 'video-trim-11111111-1111-1111-1111-111111111111.tmp';
    let orphanPresent = true;
    const orphanFile = new File([new Uint8Array(4 * kb)], orphanName);
    const removeEntry = vi.fn(async () => { orphanPresent = false; });
    const root = {
      getDirectoryHandle: vi.fn(async () => { throw new DOMException('Missing', 'NotFoundError'); }),
      entries: vi.fn(() => (async function* () {
        if (orphanPresent) yield [orphanName, { getFile: vi.fn(async () => orphanFile) }] as const;
      })()),
      removeEntry,
    };
    const originalStorage = navigator.storage;
    const originalLocks = (navigator as Navigator & { locks?: unknown }).locks;
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: vi.fn(async () => root) } });
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: vi.fn(async (_name: string, _opts: unknown, cb: (lock: object) => Promise<unknown>) => cb({})) },
    });
    const desktopManage = vi.fn(async () => ({
      sizes: { code: 0, http: 0, gpu: 0, backups: 0, temporary: 0, other: orphanPresent ? 10 * kb : 6 * kb },
      failed: false,
    }));
    window.canvaBananaDesktop = { manageStorage: desktopManage };
    try {
      render(<StorageDialog onClose={vi.fn()} openBackups={vi.fn()} />);
      await screen.findByText('10.0 KB');
      expect(screen.getByRole('button', { name: 'Clean up' }).closest('tr')?.textContent).toContain('4.0 KB');
      fireEvent.click(screen.getByRole('button', { name: 'Clean up' }));
      await screen.findByText('6.0 KB');
      expect(removeEntry).toHaveBeenCalledWith(orphanName);
    } finally {
      Object.defineProperty(navigator, 'storage', { configurable: true, value: originalStorage });
      if (originalLocks === undefined) Reflect.deleteProperty(navigator, 'locks');
      else Object.defineProperty(navigator, 'locks', { configurable: true, value: originalLocks });
    }
  });
});
