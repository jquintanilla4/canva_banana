import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const rebuildPath = (() => {
  try {
    return require.resolve('@electron/rebuild');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
})();

if (rebuildPath) {
  const requireFromRebuild = createRequire(rebuildPath);
  const manifestPath = requireFromRebuild.resolve('node-gyp/package.json');
  const installPath = join(dirname(manifestPath), 'lib', 'install.js');
  const source = readFileSync(installPath, 'utf8');
  const unpatched = '              tar.extract({\n                strip: 1,';
  const patched = '              (source) => tar.extract({\n                input: source,\n                strip: 1,';

  if (!source.includes(patched)) {
    if (!source.includes(unpatched)) {
      throw new Error('node-gyp changed its header extraction code. Recheck the tar 8 compatibility patch.');
    }
    writeFileSync(installPath, source.replace(unpatched, patched));
  }
}
