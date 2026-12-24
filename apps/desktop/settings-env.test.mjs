import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DESKTOP_SETTING_KEYS,
  NON_SECRET_DESKTOP_SETTING_KEYS,
  REQUIRED_DESKTOP_SETTING_KEYS,
  SECRET_DESKTOP_SETTING_KEYS,
  applyDesktopSettings,
  clearDesktopSettingLines,
  extractPlaintextSecrets,
  splitDesktopSettingUpdates,
  updateDesktopSettingLines,
  parseDotenvEntry,
  resolveDesktopSettingsPath,
  createDesktopSettingsMutationQueue,
  writeDesktopSettingsFileAtomic,
} from './settings-env.mjs';

let tempDirs = [];

afterEach(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

describe('settings-env', () => {
  it('pins exactly which settings are secrets', () => {
    expect(SECRET_DESKTOP_SETTING_KEYS).toEqual([
      'GEMINI_API_KEY',
      'FAL_API_KEY',
      'MOONSHOT_API_KEY',
      'OPENROUTER_API_KEY',
      'DEEPSEEK_API_KEY',
      'TOKENHUB_API_KEY',
      'QIANWEN_API_KEY',
      'ARK_API_KEY',
      'VOLCENGINE_ACCESS_KEY',
      'VOLCENGINE_SECRET_KEY',
    ]);
    expect(NON_SECRET_DESKTOP_SETTING_KEYS).toEqual(['TOKENHUB_BASE_URL', 'TOS_BUCKET_NAME', 'TOS_REGION', 'JIMENG_CANVAS_CLI_PATH']);
  });

  it('splits updates into trimmed secret and plain values', () => {
    expect(splitDesktopSettingUpdates({
      FAL_API_KEY: ' fal ',
      TOS_REGION: 'cn-beijing',
      ARK_API_KEY: '   ',
      UNKNOWN_KEY: 'x',
      GEMINI_API_KEY: 5,
    })).toEqual({ secretUpdates: { FAL_API_KEY: 'fal' }, plainUpdates: { TOS_REGION: 'cn-beijing' } });
  });

  it('extracts plaintext secrets and scrubs them from env content', () => {
    const { secrets, hasSecretLines, scrubbedContent } = extractPlaintextSecrets([
      'OTHER="keep"',
      'FAL_API_KEY="fal"',
      'ARK_API_KEY=',
      'TOS_REGION="cn-beijing"',
      '',
    ].join('\n'));
    expect(secrets).toEqual({ FAL_API_KEY: 'fal' });
    expect(hasSecretLines).toBe(true);
    expect(scrubbedContent).toBe('OTHER="keep"\nTOS_REGION="cn-beijing"\n');
  });

  it('keeps non-secret paths and line endings byte for byte when scrubbing', () => {
    const pathLine = String.raw`JIMENG_CANVAS_CLI_PATH=C:\tools\dreamina-canvas.exe`;
    expect(extractPlaintextSecrets(`FAL_API_KEY=fixture\r\n${pathLine}\r\n`).scrubbedContent).toBe(`${pathLine}\r\n`);
  });

  it('clears only requested managed assignments without rewriting other lines', () => {
    const pathLine = String.raw`JIMENG_CANVAS_CLI_PATH=C:\tools\dreamina-canvas.exe`;
    const content = `export FAL_API_KEY=fixture\r\nUNKNOWN=keep\r\n${pathLine}\r\nFAL_API_KEY=duplicate\r\n`;
    expect(clearDesktopSettingLines(content, ['FAL_API_KEY', 'UNKNOWN'])).toBe(`UNKNOWN=keep\r\n${pathLine}\r\n`);
  });

  it('updates plain settings without changing plaintext fallback keys', () => {
    const content = 'FAL_API_KEY=working\nTOS_REGION=old\nFAL_API_KEY=\n';
    expect(updateDesktopSettingLines(content, { TOS_REGION: 'new' })).toBe('FAL_API_KEY=working\nFAL_API_KEY=\nTOS_REGION="new"\n');
  });

  it.each(['', '\uFEFF'])('preserves assignment-like text inside unrelated multiline values (%j prefix)', prefix => {
    const custom = prefix + 'CUSTOM="first\nTOS_REGION=inside\nFAL_API_KEY=inside\nlast"\n';
    const content = `${custom}TOS_REGION=old\nFAL_API_KEY=real\n`;
    expect(updateDesktopSettingLines(content, { TOS_REGION: 'new' })).toBe(`${custom}FAL_API_KEY=real\nTOS_REGION="new"\n`);
    expect(extractPlaintextSecrets(content)).toEqual({
      secrets: { FAL_API_KEY: 'real' },
      hasSecretLines: true,
      scrubbedContent: `${custom}TOS_REGION=old\n`,
    });
  });

  it('preserves multiline single quotes with a literal trailing backslash', () => {
    const custom = ['CUSTOM=\'first', 'TOS_REGION=inside', 'FAL_API_KEY=inside', "last\\'", ''].join('\n');
    const content = `${custom}TOS_REGION=old\nFAL_API_KEY=real\n`;
    expect(updateDesktopSettingLines(content, { TOS_REGION: 'new' })).toBe(`${custom}FAL_API_KEY=real\nTOS_REGION="new"\n`);
    expect(clearDesktopSettingLines(content, ['FAL_API_KEY'])).toBe(`${custom}TOS_REGION=old\n`);
    expect(extractPlaintextSecrets(content).secrets).toEqual({ FAL_API_KEY: 'real' });
  });

  it('reports no secret lines for clean content', () => {
    expect(extractPlaintextSecrets('TOS_REGION="cn-beijing"\n')).toEqual({
      secrets: {},
      hasSecretLines: false,
      scrubbedContent: 'TOS_REGION="cn-beijing"\n',
    });
  });

  it('parses quoted and blank dotenv values', () => {
    expect(parseDotenvEntry('FAL_API_KEY="fal secret"')).toEqual({ key: 'FAL_API_KEY', value: 'fal secret' });
    expect(parseDotenvEntry("TOS_REGION='cn-beijing'")).toEqual({ key: 'TOS_REGION', value: 'cn-beijing' });
    expect(parseDotenvEntry('MOONSHOT_API_KEY=')).toEqual({ key: 'MOONSHOT_API_KEY', value: '' });
  });

  it('manages provider keys and the Canvas CLI path as optional desktop settings', () => {
    for (const key of ['JIMENG_CANVAS_CLI_PATH', 'OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY', 'TOKENHUB_API_KEY', 'TOKENHUB_BASE_URL', 'QIANWEN_API_KEY']) {
      expect(DESKTOP_SETTING_KEYS).toContain(key);
      expect(REQUIRED_DESKTOP_SETTING_KEYS).not.toContain(key);
    }
  });

  it('keeps an old executable path inert while saving the Canvas override', () => {
    const existing = 'JIMENG_CLI_PATH="/legacy/dreamina"\n';
    const { content, values } = applyDesktopSettings(existing, {
      updates: { JIMENG_CANVAS_CLI_PATH: '/modern/dreamina-canvas' },
    });

    expect(DESKTOP_SETTING_KEYS).not.toContain('JIMENG_CLI_PATH');
    expect(values).toEqual({ JIMENG_CANVAS_CLI_PATH: '/modern/dreamina-canvas' });
    expect(content).toContain('JIMENG_CANVAS_CLI_PATH="/modern/dreamina-canvas"');
  });

  it('writes development settings where the standalone backend reads them', () => {
    expect(resolveDesktopSettingsPath({ isPackaged: false, userDataPath: '/app-support', repoRoot: '/workspace' })).toBe(join('/workspace', '.env.local'));
    expect(resolveDesktopSettingsPath({ isPackaged: true, userDataPath: '/app-support', repoRoot: '/workspace' })).toBe(join('/app-support', '.env.local'));
  });

  it('preserves unmanaged lines while updating managed settings', () => {
    const existing = [
      '# local notes',
      'UNMANAGED=value',
      'FAL_API_KEY="old"',
      '',
    ].join('\n');

    const { content } = applyDesktopSettings(existing, {
      updates: {
        FAL_API_KEY: 'new value',
        GEMINI_API_KEY: '',
      },
    });

    expect(content).toContain('# local notes\nUNMANAGED=value');
    expect(content).toContain('FAL_API_KEY="new value"');
    expect(content).not.toContain('GEMINI_API_KEY=');
    expect(content).not.toContain('FAL_API_KEY="old"');
  });

  it('clears managed keys without touching unmanaged values', () => {
    const existing = [
      'UNMANAGED=value',
      'GEMINI_API_KEY="gemini"',
      'FAL_API_KEY="fal"',
    ].join('\n');

    const { content, values } = applyDesktopSettings(existing, { clears: ['GEMINI_API_KEY'] });

    expect(values.GEMINI_API_KEY).toBeUndefined();
    expect(values.FAL_API_KEY).toBe('fal');
    expect(content).toContain('UNMANAGED=value');
    expect(content).toContain('FAL_API_KEY="fal"');
    expect(content).not.toContain('GEMINI_API_KEY');
  });

  it('writes the final dotenv content through a temp-file rename', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'canva-banana-settings-'));
    tempDirs.push(dir);
    const envPath = join(dir, '.env.local');

    await writeDesktopSettingsFileAtomic(envPath, 'FAL_API_KEY="fal"\n');

    expect(await readFile(envPath, 'utf8')).toBe('FAL_API_KEY="fal"\n');
    expect((await readdir(dir)).filter(name => name.includes('.tmp'))).toEqual([]);
  });

  it('does not collide temp files when settings writes overlap', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'canva-banana-settings-'));
    tempDirs.push(dir);
    const envPath = join(dir, '.env.local');

    await Promise.all([
      writeDesktopSettingsFileAtomic(envPath, 'FAL_API_KEY="first"\n'),
      writeDesktopSettingsFileAtomic(envPath, 'FAL_API_KEY="second"\n'),
    ]);

    expect(['FAL_API_KEY="first"\n', 'FAL_API_KEY="second"\n']).toContain(await readFile(envPath, 'utf8'));
    expect((await readdir(dir)).filter(name => name.includes('.tmp'))).toEqual([]);
  });

  it('serialises settings read-modify-write mutations', async () => {
    const runMutation = createDesktopSettingsMutationQueue();
    const events = [];
    let releaseFirst;
    const firstGate = new Promise(resolveGate => {
      releaseFirst = resolveGate;
    });

    const first = runMutation(async () => {
      events.push('first:start');
      await firstGate;
      events.push('first:end');
    });
    const second = runMutation(async () => {
      events.push('second:start');
    });
    await new Promise(resolveTick => setTimeout(resolveTick, 5));
    expect(events).toEqual(['first:start']);

    releaseFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('keeps running queued settings mutations after one fails', async () => {
    const runMutation = createDesktopSettingsMutationQueue();

    await expect(runMutation(async () => { throw new Error('write failed'); })).rejects.toThrow('write failed');
    await expect(runMutation(async () => 'saved')).resolves.toBe('saved');
  });
});
