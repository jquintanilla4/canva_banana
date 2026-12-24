import { describe, expect, it } from 'vitest';
import { buildAboutPanelOptions } from './about-panel.mjs';
import { appInfo, formatMessage, localeOptions } from '../../packages/localization/index.mjs';

const buildOptions = locale => buildAboutPanelOptions({
  appName: 'The Institute',
  version: '1.2.3',
  year: 2026,
  appInfo,
  t: (key, values) => formatMessage(locale, key, values),
});

describe('about panel options', () => {
  it('shows the app name, version and publisher', () => {
    expect(buildOptions('en')).toMatchObject({
      applicationName: 'The Institute',
      applicationVersion: '1.2.3',
      copyright: '© 2026 The Institute',
    });
    expect(buildOptions('en').credits).toContain('Made by The Institute');
  });

  it.each(localeOptions.map(({ id }) => id))('credits React Flow in %s', locale => {
    const { credits } = buildOptions(locale);
    expect(credits).toContain('React Flow (xyflow) https://reactflow.dev');
    expect(credits).not.toContain('about.');
  });
});
