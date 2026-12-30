export const buildAboutPanelOptions = ({ appName, version, appInfo, t, year = new Date().getFullYear() }) => ({
  applicationName: appName,
  applicationVersion: version,
  version: '',
  copyright: `© ${year} ${appInfo.publisher}`,
  credits: [
    t('about.madeBy', { publisher: appInfo.publisher }),
    '',
    t('about.openSource'),
    ...appInfo.openSource.map(({ name, author, url }) => `${name} (${author}) ${url}`),
  ].join('\n'),
});
