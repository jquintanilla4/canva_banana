import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { localeOptions, normalizeLocale } from '../../packages/localization/index.mjs';
import en from '../../packages/localization/en.json' with { type: 'json' };
import ja from '../../packages/localization/ja.json' with { type: 'json' };
import zhCN from '../../packages/localization/zh-CN.json' with { type: 'json' };
import koKR from '../../packages/localization/ko-KR.json' with { type: 'json' };
import { readLocalePreference, writeLocalePreference } from './locale-preference.mjs';

it('persists the language and recovers from a missing or invalid preference', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'canva-banana-locale-'));
  const preferencePath = join(directory, 'locale.json');
  try {
    expect(await readLocalePreference(preferencePath, normalizeLocale)).toBe('en');
    for (const { id } of localeOptions) {
      await writeLocalePreference(preferencePath, id);
      expect(await readLocalePreference(preferencePath, normalizeLocale)).toBe(id);
    }
    await writeFile(preferencePath, '{');
    expect(await readLocalePreference(preferencePath, normalizeLocale)).toBe('en');
    await writeFile(preferencePath, '{"locale":"unknown"}');
    expect(await readLocalePreference(preferencePath, normalizeLocale)).toBe('en');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it.each([['Japanese', ja], ['Simplified Chinese', zhCN], ['Korean', koKR]])('matches English message keys and placeholders in %s', (_language, catalog) => {
  const placeholders = value => (value.match(/\{\w+\}/g) ?? []).sort();
  expect(Object.keys(catalog).sort()).toEqual(Object.keys(en).sort());
  for (const [key, english] of Object.entries(en)) {
    expect(catalog[key].trim(), key).not.toBe('');
    expect(placeholders(catalog[key]), key).toEqual(placeholders(english));
  }
});
