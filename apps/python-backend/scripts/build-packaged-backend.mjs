import { runUv } from './run-uv.mjs';

const collectedSubmodules = ['uvicorn', 'fastapi', 'starlette', 'websockets', 'httptools', 'watchfiles'];

runUv(
  [
    'run',
    '--project',
    '../../packages/runtime/python',
    '--with',
    'pyinstaller',
    'pyinstaller',
    '--noconfirm',
    '--clean',
    '--onedir',
    '--name',
    'canva-banana-python-backend',
    '--paths',
    '../../packages/runtime/python/src',
    '--distpath',
    'dist',
    '--workpath',
    'build/pyinstaller',
    '--specpath',
    'build/pyinstaller',
    ...collectedSubmodules.flatMap(name => ['--collect-submodules', name]),
    '../../packages/runtime/python/src/uvpython_service/packaged_launcher.py',
  ],
  { PYTHONWARNINGS: 'ignore:invalid escape sequence:SyntaxWarning' },
);
