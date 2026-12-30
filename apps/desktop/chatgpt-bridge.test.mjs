import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createChatGPTStorage } from './chatgpt-bridge.mjs';

describe('desktop ChatGPT credentials', () => {
  it('writes only cipher output and preserves the file if encryption is unavailable', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'chatgpt-store-'));
    try {
      const path = join(dir, 'chatgpt.enc');
      const data = { hostId: 'host', active: 'id', profiles: [{ id: 'id', email: '', clientId: 'client', subject: 'subject', grant: { access: 'private' } }] };
      const cipher = {
        isAvailable: vi.fn(async () => true),
        encrypt: vi.fn(async () => 'ciphertext'),
        decrypt: vi.fn(async () => ({ value: JSON.stringify(data) })),
      };
      const storage = createChatGPTStorage(path, cipher);
      expect(await storage.read()).toBeNull();
      await storage.write(data);
      expect(cipher.encrypt).toHaveBeenCalledWith(JSON.stringify(data));
      expect(await readFile(path, 'utf8')).toBe('ciphertext');
      expect(await storage.read()).toEqual(data);
      expect(cipher.decrypt).toHaveBeenCalledWith('ciphertext');
      cipher.decrypt.mockResolvedValueOnce({ value: JSON.stringify({ ...data, profiles: [{}] }) });
      await expect(storage.read()).rejects.toMatchObject({ code: 'CHATGPT_UNREADABLE' });
      cipher.decrypt.mockRejectedValueOnce(new Error('Bad data'));
      await expect(storage.read()).rejects.toMatchObject({ code: 'CHATGPT_UNREADABLE' });
      cipher.isAvailable.mockResolvedValue(false);
      await expect(storage.read()).rejects.toThrow('Secure storage unavailable');
      await expect(storage.write({})).rejects.toThrow();
      expect(await readFile(path, 'utf8')).toBe('ciphertext');
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
