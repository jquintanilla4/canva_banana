import { posix, win32 } from 'node:path';

export const getVenvLayout = (venvDir, platform = process.platform) => {
  if (platform === 'win32') {
    return {
      python: win32.join(venvDir, 'Scripts', 'python.exe'),
      sentinel: win32.join(venvDir, 'Scripts', 'uvicorn.exe'),
      checksSentinelShebang: false,
    };
  }
  return {
    python: posix.join(venvDir, 'bin', 'python'),
    sentinel: posix.join(venvDir, 'bin', 'uvicorn'),
    checksSentinelShebang: true,
  };
};
