import { runUv } from './run-uv.mjs';

runUv(
  [
    'run',
    '--project',
    '../../packages/runtime/python',
    'uvicorn',
    'uvpython_service.main:app',
    '--app-dir',
    '../../packages/runtime/python/src',
    '--reload',
    '--host',
    '0.0.0.0',
    '--port',
    '8000',
  ],
  { CANVA_BANANA_ENV_DIR: '../..' },
);
