import { arch as getHostArch } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notarize } from '@electron/notarize';
import { createMacDmg } from './create-mac-dmg.mjs';
import {
  assertPackagedPythonBackendTargetArch,
  getFlagValue,
  getMacAppPath,
  resolveConcreteTargetArchs,
} from './mac-package-targets.mjs';
import {
  assertTrialBuildTargetPlatform,
  getBuildVariantArgs,
  parseBuildVariantArgs,
} from './build-variant-options.mjs';
import { collectPackageArgs, createPackageStepRunner, withTargetArgs } from './package-cli.mjs';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const desktopDir = resolve(scriptsDir, '..'); // Runs Forge from the Electron app root.
const repoRoot = resolve(desktopDir, '../..'); // Locates the shared Forge output directory.
const [mode = 'package', ...cliArgs] = process.argv.slice(2);
const signingIdentity = process.env.APPLE_SIGNING_IDENTITY?.trim();
const notarizeKeychainProfile = process.env.APPLE_NOTARIZE_KEYCHAIN_PROFILE?.trim();
const notarizeKeychain = process.env.APPLE_NOTARIZE_KEYCHAIN?.trim();
const notarizeAppleId = process.env.APPLE_ID?.trim();
const notarizePassword = process.env.APPLE_APP_SPECIFIC_PASSWORD?.trim();
const notarizeTeamId = process.env.APPLE_TEAM_ID?.trim();

const notarizeConfig = notarizeKeychainProfile
  ? {
      keychainProfile: notarizeKeychainProfile,
      ...(notarizeKeychain ? { keychain: notarizeKeychain } : {}),
    }
  : notarizeAppleId && notarizePassword && notarizeTeamId
    ? {
        appleId: notarizeAppleId,
        appleIdPassword: notarizePassword,
        teamId: notarizeTeamId,
      }
    : undefined;

const steps = createPackageStepRunner(desktopDir);

const validateNotarizationConfig = (targetPlatform) => { // Fails release signing before expensive packaging starts.
  if (process.platform === 'darwin' && targetPlatform === 'darwin' && signingIdentity && !notarizeConfig) {
    throw new Error('APPLE_SIGNING_IDENTITY requires Apple notarization credentials. Set APPLE_NOTARIZE_KEYCHAIN_PROFILE or APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, and APPLE_TEAM_ID.');
  }
};

const notarizeMacApp = async (targetArch, targetPlatform) => { // Notarizes the signed app before makers package it.
  if (process.platform !== 'darwin' || targetPlatform !== 'darwin' || !signingIdentity) {
    return;
  }

  const appPath = getMacAppPath(repoRoot, targetPlatform, targetArch);
  await notarize({ appPath, ...notarizeConfig });
};

if (!['package', 'make'].includes(mode)) {
  throw new Error(`Unknown packaging mode "${mode}". Use "package" or "make".`);
}

if (cliArgs.includes('--help') || cliArgs.includes('-h')) {
  steps.forge('electron forge help', [mode, '--help']);
  process.exit(0);
}

const { metadata: buildMetadata, passthroughArgs } = parseBuildVariantArgs(cliArgs);
const targetArch = getFlagValue(passthroughArgs, ['--arch', '-a']) ?? process.env.npm_config_arch ?? getHostArch();
const targetPlatform = getFlagValue(passthroughArgs, ['--platform', '-p']) ?? process.env.npm_config_platform ?? process.platform;
assertTrialBuildTargetPlatform(buildMetadata, targetPlatform);
if (targetPlatform !== 'darwin') {
  throw new Error(`package-mac-app only builds macOS targets, got "${targetPlatform}". Use npm run package:win or npm run make:win for Windows.`);
}
const packageArgs = withTargetArgs(collectPackageArgs(passthroughArgs), targetArch, targetPlatform);
const makeArgs = withTargetArgs(passthroughArgs, targetArch, targetPlatform);
const concreteTargetArchs = resolveConcreteTargetArchs(targetArch, targetPlatform);

validateNotarizationConfig(targetPlatform);
assertPackagedPythonBackendTargetArch(targetArch, targetPlatform, getHostArch());
steps.npm('desktop build', ['run', 'build', '--', ...getBuildVariantArgs(buildMetadata)]);
steps.forge('electron forge package', ['package', ...packageArgs]);

for (const concreteTargetArch of concreteTargetArchs) {
  await notarizeMacApp(concreteTargetArch, targetPlatform);
  steps.node('mac app verification', [
    'scripts/verify-mac-app.mjs',
    '--arch',
    concreteTargetArch,
    '--platform',
    targetPlatform,
  ]);
}

if (mode === 'make') {
  steps.forge('electron forge make', ['make', '--skip-package', ...makeArgs]);
  if (targetPlatform === 'darwin') {
    for (const concreteTargetArch of concreteTargetArchs) {
      await createMacDmg(
        getMacAppPath(repoRoot, targetPlatform, concreteTargetArch),
        resolve(repoRoot, 'out/make/dmg', concreteTargetArch, 'The Institute.dmg'),
      );
    }
  }
}
