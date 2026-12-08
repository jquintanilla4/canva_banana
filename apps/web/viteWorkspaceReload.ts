import path from 'node:path';
import { normalizePath } from 'vite';
import type { Plugin } from 'vite';

export const reloadWorkspaceBuildPlugin = (workspaceRoot: string): Plugin => {
  const workspaceDist = `${normalizePath(path.resolve(workspaceRoot, 'dist'))}/`;

  return {
    name: 'reload-workspace-build',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(workspaceRoot);
    },
    hotUpdate({ file, type }) {
      if (this.environment.name !== 'client' || !file.startsWith(workspaceDist) || !file.endsWith('.js')) {
        return;
      }
      if (type !== 'delete') {
        this.environment.moduleGraph.invalidateAll();
        this.environment.hot.send({ type: 'full-reload' });
      }
      return [];
    },
  };
};
