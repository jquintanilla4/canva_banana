import { readFile } from 'node:fs/promises';
import { writeDesktopSettingsFileAtomic } from './settings-env.mjs';

export const createChatGPTStorage = (path, cipher) => ({
  async read() {
    const encrypted = await readFile(path, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (encrypted === null) return null;
    if (!await cipher.isAvailable()) throw new Error('Secure storage unavailable');
    try {
      const data = JSON.parse((await cipher.decrypt(encrypted)).value);
      if (typeof data?.hostId !== 'string' || !Array.isArray(data.profiles) ||
          !data.profiles.every(profile => typeof profile?.id === 'string' && typeof profile.clientId === 'string' &&
            typeof profile.subject === 'string' && typeof profile.email === 'string') ||
          (data.active !== null && !data.profiles.some(profile => profile.id === data.active && profile.grant))) {
        throw new Error('Invalid ChatGPT profile');
      }
      return data;
    } catch (cause) {
      throw Object.assign(new Error('Unreadable ChatGPT credentials', { cause }), { code: 'CHATGPT_UNREADABLE' });
    }
  },
  async write(state) {
    if (!await cipher.isAvailable()) throw new Error('Secure storage unavailable');
    await writeDesktopSettingsFileAtomic(path, await cipher.encrypt(JSON.stringify(state)));
  },
});

export const registerChatGPT = ({ ipcMain, shell, getWindow, getOptions, getModuleUrl }) => {
  let pending;
  const load = () => {
    pending ??= import(new URL('./chatgpt-assistant.mjs', getModuleUrl())).then(({ createChatGPTAssistant }) =>
      createChatGPTAssistant({ ...getOptions(), openBrowser: url => shell.openExternal(url) }));
    return pending;
  };
  const handle = (action, handler) => ipcMain.handle(`canva-banana:chatgpt-${action}`, async (event, ...args) => {
    const contents = getWindow()?.webContents;
    if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame) throw new Error('Invalid sender');
    return handler(await load(), event.senderFrame, ...args);
  });
  handle('account', (service, _frame, action, id) => service.account(action, id));
  handle('models', service => service.models());
  handle('usage', () => shell.openExternal('https://chatgpt.com/settings/usage'));
  handle('stop', (service, _frame, id) => service.stop(id));
  handle('stream', (service, frame, request) => service.stream(request, event => {
    frame.send('canva-banana:chatgpt-event', request.requestId, event);
  }));
  return () => { void pending?.then(service => service.close()).catch(() => {}); };
};
