import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SQUIRREL_APP_NAME, WINDOWS_EXECUTABLE_NAME } from './squirrel-startup.mjs';

const desktopDir = dirname(fileURLToPath(import.meta.url));
const appBundleId = 'com.theinstitute.app';
const entitlementsPath = resolve(desktopDir, 'entitlements.mac.plist');
const iconBasePath = resolve(desktopDir, 'assets/icon');
const windowsSetupIconPath = resolve(desktopDir, 'assets/icon.ico');
const appDisplayName = 'The Institute';
const appAuthor = 'The Institute';
const appDescription = 'The Institute desktop canvas';
const signingIdentity = process.env.APPLE_SIGNING_IDENTITY?.trim();
const hasReleaseSigning = Boolean(signingIdentity);

export default {
  outDir: '../../out',
  packagerConfig: {
    name: appDisplayName,
    executableName: WINDOWS_EXECUTABLE_NAME,
    icon: iconBasePath,
    appBundleId,
    appCategoryType: 'public.app-category.graphics-design',
    asar: true,
    osxSign: {
      identity: signingIdentity ?? '-',
      identityValidation: hasReleaseSigning,
      optionsForFile: () => ({
        entitlements: entitlementsPath,
        hardenedRuntime: hasReleaseSigning,
      }),
      continueOnError: false,
    },
    extraResource: [
      'resources/web',
      'resources/python-backend',
      'resources/app-icons',
    ],
    win32metadata: {
      CompanyName: appAuthor,
      ProductName: appDisplayName,
      FileDescription: appDisplayName,
      OriginalFilename: `${WINDOWS_EXECUTABLE_NAME}.exe`,
    },
    extendInfo: {
      CFBundleDisplayName: 'The Institute',
      NSMicrophoneUsageDescription: 'The Institute uses the microphone to record audio prompts.',
    },
    ignore: [
      /^\/resources(?:\/|$)/,
    ],
  },
  makers: [
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'win32'],
    },
    {
      name: '@electron-forge/maker-squirrel',
      platforms: ['win32'],
      config: {
        name: SQUIRREL_APP_NAME,
        exe: `${WINDOWS_EXECUTABLE_NAME}.exe`,
        setupExe: `${SQUIRREL_APP_NAME}Setup.exe`,
        setupIcon: windowsSetupIconPath,
        authors: appAuthor,
        description: appDescription,
      },
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
  ],
};
