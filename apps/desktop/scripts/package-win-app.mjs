import { arch as getHostArch } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPackagedPythonBackendTargetArch, getFlagValue } from './mac-package-targets.mjs';
import { assertTrialBuildTargetPlatform, parseBuildVariantArgs } from './build-variant-options.mjs';
import { collectPackageArgs, createPackageStepRunner, withTargetArgs } from './package-cli.mjs';

const WINDOWS_TARGET_PLATFORM = 'win32';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(scriptsDir, '..');
const [mode = 'package', ...cliArgs] = process.argv.slice(2);
const steps = createPackageStepRunner(desktopDir);

if (!['package', 'make'].includes(mode)) {
  throw new Error(`Unknown packaging mode "${mode}". Use "package" or "make".`);
}

if (cliArgs.includes('--help') || cliArgs.includes('-h')) {
  steps.forge('electron forge help', [mode, '--help']);
  process.exit(0);
}

const { metadata: buildMetadata, passthroughArgs } = parseBuildVariantArgs(cliArgs);
const targetArch = getFlagValue(passthroughArgs, ['--arch', '-a']) ?? process.env.npm_config_arch ?? getHostArch();
const targetPlatform = getFlagValue(passthroughArgs, ['--platform', '-p']) ?? WINDOWS_TARGET_PLATFORM;
assertTrialBuildTargetPlatform(buildMetadata, targetPlatform);
if (targetPlatform !== WINDOWS_TARGET_PLATFORM) {
  throw new Error(`package-win-app only builds Windows targets, got "${targetPlatform}". Use npm run package:mac for macOS.`);
}

assertPackagedPythonBackendTargetArch(targetArch, targetPlatform, getHostArch());
const packageArgs = withTargetArgs(collectPackageArgs(passthroughArgs), targetArch, targetPlatform);
const makeArgs = withTargetArgs(passthroughArgs, targetArch, targetPlatform);

steps.npm('desktop build', ['run', 'build']);
steps.forge('electron forge package', ['package', ...packageArgs]);
steps.node('windows app verification', ['scripts/verify-win-app.mjs', '--arch', targetArch, '--platform', targetPlatform]);

if (mode === 'make') {
  steps.forge('electron forge make', ['make', '--skip-package', ...makeArgs]);
}
