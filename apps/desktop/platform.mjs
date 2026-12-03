export const PYTHON_BACKEND_EXECUTABLE_BASENAME = 'canva-banana-python-backend';

const WINDOWS_RESERVED_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]/g;
const WINDOWS_TRAILING_DOTS_AND_SPACES = /[. ]+$/;
const WINDOWS_DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\..*)?$/i;

export const isWindows = (platform = process.platform) => platform === 'win32';

export const isMac = (platform = process.platform) => platform === 'darwin';

export const isLinux = (platform = process.platform) => platform === 'linux';

export const withExecutableExtension = (name, platform = process.platform) => (
  isWindows(platform) ? `${name}.exe` : name
);

export const getPythonBackendExecutableName = (platform = process.platform) => (
  withExecutableExtension(PYTHON_BACKEND_EXECUTABLE_BASENAME, platform)
);

export const sanitizeWindowsFileName = (fileName) => {
  const withoutReservedCharacters = fileName.replace(WINDOWS_RESERVED_CHARACTERS, '_');
  const withoutTrailingDots = withoutReservedCharacters.replace(WINDOWS_TRAILING_DOTS_AND_SPACES, '');
  return WINDOWS_DEVICE_NAME.test(withoutTrailingDots) ? `_${withoutTrailingDots}` : withoutTrailingDots;
};
