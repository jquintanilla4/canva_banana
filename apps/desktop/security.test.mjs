import { describe, expect, it } from 'vitest';
import {
  SNAPSHOT_MEDIA_PROTOCOL,
  SNAPSHOT_MEDIA_PROTOCOL_PRIVILEGES,
  getDevRendererUrl,
  isAllowedAudioPermissionRequest,
  isFileUrlInsideDirectory,
} from './security.mjs';

describe('desktop security helpers', () => {
  it('ignores dev renderer overrides in packaged builds', () => {
    const env = { ELECTRON_RENDERER_URL: 'https://renderer.example.test' };

    expect(getDevRendererUrl(env, true)).toBeUndefined();
  });

  it('allows only local dev renderer overrides in unpackaged builds', () => {
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'http://localhost:3000' }, false)).toBe('http://localhost:3000');
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'http://127.0.0.1:3000' }, false)).toBe('http://127.0.0.1:3000');
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'http://[::1]:3000' }, false)).toBe('http://[::1]:3000');
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'file:///tmp/canva-banana/index.html' }, false)).toBeUndefined();
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'https://renderer.example.test' }, false)).toBeUndefined();
    expect(getDevRendererUrl({ ELECTRON_RENDERER_URL: 'notaurl' }, false)).toBeUndefined();
  });

  it('allows only audio media permission requests', () => {
    expect(isAllowedAudioPermissionRequest('media', { mediaTypes: ['audio'] })).toBe(true);
    expect(isAllowedAudioPermissionRequest('media', { mediaTypes: ['video'] })).toBe(false);
    expect(isAllowedAudioPermissionRequest('media', { mediaTypes: ['audio', 'video'] })).toBe(false);
    expect(isAllowedAudioPermissionRequest('notifications', { mediaTypes: ['audio'] })).toBe(false);
  });

  it('enables CORS and streaming for snapshot media', () => {
    expect(SNAPSHOT_MEDIA_PROTOCOL).toBe('canva-banana-snapshot');
    expect(SNAPSHOT_MEDIA_PROTOCOL_PRIVILEGES).toMatchObject({
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
    });
  });
});

describe('renderer navigation file URL checks', () => {
  it('allows files inside the renderer directory on POSIX', () => {
    expect(isFileUrlInsideDirectory('file:///Applications/The%20Institute.app/Contents/Resources/web/index.html', '/Applications/The Institute.app/Contents/Resources/web', 'darwin')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///Applications/The%20Institute.app/Contents/Resources/WEB/index.html', '/Applications/The Institute.app/Contents/Resources/web', 'darwin')).toBe(false);
  });

  it('rejects sibling directories that share a prefix', () => {
    expect(isFileUrlInsideDirectory('file:///opt/app/web-evil/index.html', '/opt/app/web', 'linux')).toBe(false);
    expect(isFileUrlInsideDirectory('file:///C:/App/web-evil/index.html', 'C:\\App\\web', 'win32')).toBe(false);
  });

  it('compares Windows drive letters and folders case-insensitively', () => {
    const rendererDir = 'C:\\Program Files\\The Institute\\resources\\web';
    expect(isFileUrlInsideDirectory('file:///c:/program%20files/the%20institute/Resources/web/index.html', rendererDir, 'win32')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///C:/Program%20Files/The%20Institute/resources/web/assets/app.js', rendererDir, 'win32')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///D:/Program%20Files/The%20Institute/resources/web/index.html', rendererDir, 'win32')).toBe(false);
  });

  it('requires matching UNC hosts on Windows', () => {
    expect(isFileUrlInsideDirectory('file://SERVER/share/web/index.html', '\\\\server\\share\\web', 'win32')).toBe(true);
    expect(isFileUrlInsideDirectory('file://other/share/web/index.html', '\\\\server\\share\\web', 'win32')).toBe(false);
  });

  it('rejects encoded separator traversal on Windows', () => {
    const rendererDir = 'C:\\App\\resources\\web';
    expect(isFileUrlInsideDirectory('file:///C:/App/resources/web/%5C..%5C..%5Csecret.html', rendererDir, 'win32')).toBe(false);
    expect(isFileUrlInsideDirectory('file:///C:/App/resources/web/..%5C..%5Csecret.html', rendererDir, 'win32')).toBe(false);
    expect(isFileUrlInsideDirectory('file:///C:/App/resources/web/%2E%2E/secret.html', rendererDir, 'win32')).toBe(false);
  });

  it('rejects encoded separator traversal on POSIX', () => {
    expect(isFileUrlInsideDirectory('file:///opt/app/web/..%2F..%2Fsecret.html', '/opt/app/web', 'linux')).toBe(false);
  });

  it('rejects the renderer directory itself', () => {
    expect(isFileUrlInsideDirectory('file:///opt/app/web/', '/opt/app/web', 'linux')).toBe(false);
    expect(isFileUrlInsideDirectory('file:///C:/App/web/', 'C:\\App\\web', 'win32')).toBe(false);
  });

  it('allows names that only start with two dots', () => {
    expect(isFileUrlInsideDirectory('file:///opt/app/web/..assets/app.js', '/opt/app/web', 'linux')).toBe(true);
  });

  it('handles renderer directories containing brackets', () => {
    expect(isFileUrlInsideDirectory('file:///opt/My%20App%20[beta]/web/index.html', '/opt/My App [beta]/web', 'darwin')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///opt/My%20App%20%5Bbeta%5D/web/index.html', '/opt/My App [beta]/web', 'darwin')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///C:/My%20App%20[beta]/web/index.html', 'C:\\My App [beta]\\web', 'win32')).toBe(true);
    expect(isFileUrlInsideDirectory('file:///opt/My%20App%20[beta]/other/index.html', '/opt/My App [beta]/web', 'darwin')).toBe(false);
  });

  it('rejects non-file and malformed URLs', () => {
    expect(isFileUrlInsideDirectory('https://example.com/web/index.html', '/opt/app/web', 'linux')).toBe(false);
    expect(isFileUrlInsideDirectory('not a url', '/opt/app/web', 'linux')).toBe(false);
  });
});
