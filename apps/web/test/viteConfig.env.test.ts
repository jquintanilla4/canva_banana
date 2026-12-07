// @vitest-environment node

import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createServer, normalizePath } from 'vite';
import type { ConfigEnv, UserConfig } from 'vite';
import viteConfig from '../vite.config';
import { reloadWorkspaceBuildPlugin } from '../viteWorkspaceReload';

describe('vite env defines', () => {
  it('uses relative asset paths for packaged Electron file URLs', async () => {
    const env: ConfigEnv = { command: 'build', mode: 'test' };
    const config = typeof viteConfig === 'function' ? await viteConfig(env) : viteConfig;

    expect((config as UserConfig).base).toBe('./'); // Packaged file:// pages cannot resolve /assets from disk root.
  });

  it('defines the Jimeng API base URL for browser bundles', async () => {
    const previousBaseUrl = process.env.JIMENG_API_BASE_URL;
    process.env.JIMENG_API_BASE_URL = 'http://jimeng.test';
    const env: ConfigEnv = { command: 'build', mode: 'test' };

    try {
      const config = typeof viteConfig === 'function' ? await viteConfig(env) : viteConfig;
      const define = (config as UserConfig).define ?? {};

      expect(define['process.env.JIMENG_API_BASE_URL']).toBe(JSON.stringify('http://jimeng.test')); // Prevent raw process.env access in browsers.
    } finally {
      if (previousBaseUrl === undefined) {
        delete process.env.JIMENG_API_BASE_URL;
      } else {
        process.env.JIMENG_API_BASE_URL = previousBaseUrl;
      }
    }
  });

  it('removes Gemini secrets from desktop package builds', async () => {
    const previousDesktopPackage = process.env.CANVA_BANANA_DESKTOP_PACKAGE;
    const previousGeminiKey = process.env.GEMINI_API_KEY;
    process.env.CANVA_BANANA_DESKTOP_PACKAGE = '1';
    process.env.GEMINI_API_KEY = 'gemini-secret';
    const env: ConfigEnv = { command: 'build', mode: 'test' };

    try {
      const config = typeof viteConfig === 'function' ? await viteConfig(env) : viteConfig;
      const define = (config as UserConfig).define ?? {};

      expect(define['process.env.API_KEY']).toBe('undefined'); // Desktop keys come from main-process IPC.
      expect(define['process.env.GEMINI_API_KEY']).toBe('undefined'); // Avoid baking local secrets into app assets.
    } finally {
      if (previousDesktopPackage === undefined) {
        delete process.env.CANVA_BANANA_DESKTOP_PACKAGE;
      } else {
        process.env.CANVA_BANANA_DESKTOP_PACKAGE = previousDesktopPackage;
      }
      if (previousGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = previousGeminiKey;
      }
    }
  });
});

describe('workspace development rebuilds', () => {
  it.each(['workspace.js', 'chunks/export-image.js'])('serves fresh %s after real writes and rebuilds', async (filename) => {
    const fixture = await realpath(await mkdtemp(join(tmpdir(), 'canva-banana-vite-test-')));
    const root = join(fixture, 'apps/web');
    const workspaceRoot = join(fixture, 'packages/workspace');
    const workspaceDist = join(workspaceRoot, 'dist');
    const file = join(workspaceDist, filename);
    const moduleUrl = `/@fs/${normalizePath(file)}`;
    let server: Awaited<ReturnType<typeof createServer>> | undefined;

    try {
      await mkdir(root, { recursive: true });
      await mkdir(join(file, '..'), { recursive: true });
      await writeFile(file, 'export const version = "initial";');
      server = await createServer({
        configFile: false,
        root,
        cacheDir: join(fixture, '.cache'),
        plugins: [reloadWorkspaceBuildPlugin(workspaceRoot)],
        server: {
          middlewareMode: true,
          ws: false,
          fs: { allow: [fixture] },
          watch: { usePolling: true, interval: 10, atomic: false },
        },
        optimizeDeps: { noDiscovery: true, include: [] },
      });
      const send = vi.spyOn(server.environments.client.hot, 'send');
      const changes: string[] = [];
      server.watcher.on('unlink', (deletedFile) => changes.push(normalizePath(deletedFile)));
      const watcher = server.watcher;
      await vi.waitFor(() => expect(watcher.getWatched()[dirname(file)] ?? []).toContain(basename(file)));
      expect((await server.transformRequest(moduleUrl))?.code).toContain('"initial"');

      await writeFile(file, 'export const version = "updated";');
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'full-reload' }));
      expect((await server.transformRequest(moduleUrl))?.code).toContain('"updated"');

      for (const removeDirectory of [false, true]) {
        await delay(50);
        send.mockClear();
        changes.length = 0;
        await rm(removeDirectory ? workspaceDist : file, { recursive: true });
        await vi.waitFor(() => expect(changes).toContain(normalizePath(file)));
        expect(send).not.toHaveBeenCalled();
        await mkdir(join(file, '..'), { recursive: true });
        const version = removeDirectory ? 'directory-rebuilt' : 'file-rebuilt';
        await writeFile(file, `export const version = "${version}";`);
        await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'full-reload' }));
        expect((await server.transformRequest(moduleUrl))?.code).toContain(`"${version}"`);
      }

      await delay(50);
      send.mockClear();
      await writeFile(file, 'export const version = "after-rebuild";');
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'full-reload' }));
      expect((await server.transformRequest(moduleUrl))?.code).toContain('"after-rebuild"');
    } finally {
      await server?.close();
      await rm(fixture, { recursive: true, force: true });
    }
  });
});
