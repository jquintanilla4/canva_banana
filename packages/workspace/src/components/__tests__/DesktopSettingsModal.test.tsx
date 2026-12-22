import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopSettingsModal } from '../DesktopSettingsModal';
import type { DesktopSettingsKey, DesktopSettingsStatus } from '../../services/runtimeConfig';

const keys: DesktopSettingsKey[] = [
  'GEMINI_API_KEY',
  'FAL_API_KEY',
  'MOONSHOT_API_KEY',
  'QIANWEN_API_KEY',
  'OPENROUTER_API_KEY',
  'DEEPSEEK_API_KEY',
  'TOKENHUB_API_KEY',
  'TOKENHUB_BASE_URL',
  'ARK_API_KEY',
  'VOLCENGINE_ACCESS_KEY',
  'VOLCENGINE_SECRET_KEY',
  'TOS_BUCKET_NAME',
  'TOS_REGION',
  'JIMENG_CANVAS_CLI_PATH',
];

const optionalKeys: DesktopSettingsKey[] = ['JIMENG_CANVAS_CLI_PATH', 'QIANWEN_API_KEY', 'OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY', 'TOKENHUB_API_KEY', 'TOKENHUB_BASE_URL'];

const buildStatus = (presentKeys: DesktopSettingsKey[] = []): DesktopSettingsStatus => ({
  configPath: '/Users/qa/Library/Application Support/The Institute/.env.local',
  fields: Object.fromEntries(keys.map(key => [key, {
    present: presentKeys.includes(key),
    required: !optionalKeys.includes(key),
    secret: key.endsWith('_KEY') || key.includes('API_KEY'),
  }])) as DesktopSettingsStatus['fields'],
  profiles: Object.fromEntries(keys.filter(key => key.endsWith('_API_KEY')).map(service => {
    const fields = service === 'ARK_API_KEY' ? [service, 'VOLCENGINE_ACCESS_KEY', 'VOLCENGINE_SECRET_KEY'] : [service];
    const present = fields.filter(key => presentKeys.includes(key as DesktopSettingsKey));
    return [service, { fields, activeId: 'default', entries: present.length ? [{ id: 'default', name: '', fields: present, suffix: '' }] : [] }];
  })),
  missingKeys: keys.filter(key => !optionalKeys.includes(key) && !presentKeys.includes(key)),
  isPackaged: true,
  serviceStatus: {
    secureBackend: { state: 'ready', url: 'http://localhost:8787' },
    pythonBackend: { state: 'ready', url: 'http://localhost:8000' },
  },
});

describe('DesktopSettingsModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.canvaBananaDesktop;
  });

  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const add = (provider: string, name: string, value: string) => {
    click('Add ' + provider + ' key');
    fill('Key name', name);
    const label = provider + ' API Key';
    expect(screen.getByLabelText(label).getAttribute('type')).toBe('password');
    fill(label, value);
    click('Add key');
  };

  it('preserves saved secrets when their inputs are left blank', async () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus(['GEMINI_API_KEY']));
    window.canvaBananaDesktop = { saveSettings };

    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={buildStatus(['GEMINI_API_KEY'])}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByRole('dialog', { name: /manage keys/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /close manage keys/i })).toBeTruthy();
    click(/Active key for Gemini/);
    click('Edit Default');
    expect(screen.getByLabelText('Gemini API Key').getAttribute('type')).toBe('password');
    click('Cancel');

    fireEvent.click(screen.getByRole('button', { name: /apply settings/i }));

    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({}));
  });

  it('preserves an unnamed credential and shows backend diagnostics', () => {
    const status = buildStatus(['FAL_API_KEY']);
    status.serviceStatus.pythonBackend = { state: 'unavailable', error: 'Missing executable' };
    const saveSettings = vi.fn().mockResolvedValue(status);
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={status} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click(/Active key for FAL/);
    click('Edit Default');
    fill('FAL API Key', 'changed');
    click('Done');
    click('Advanced');
    expect(screen.getByText(/Python unavailable.*Missing executable/)).toBeTruthy();
    click('Apply Settings');
    expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [expect.objectContaining({
      entries: [{ id: 'default', name: '', values: { FAL_API_KEY: 'changed' } }],
    })] });
  });

  it('distinguishes a named key from a translated default with the same label', () => {
    const status = buildStatus(['FAL_API_KEY']);
    status.profiles?.FAL_API_KEY?.entries.push({ id: 'work', name: 'Default', fields: ['FAL_API_KEY'], suffix: '1234' });
    render(<DesktopSettingsModal isOpen initialStatus={status} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click(/Active key for FAL/);
    expect(screen.getByRole('button', { name: 'Remove Default' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Default (2)' })).toBeTruthy();
  });

  it('never turns a recovered key into an implicit removal', () => {
    const status = buildStatus();
    status.profiles = { FAL_API_KEY: { fields: ['FAL_API_KEY'], activeId: '', entries: [], mode: 'locked' } };
    const saveSettings = vi.fn().mockResolvedValue(status);
    window.canvaBananaDesktop = { saveSettings };
    const props = { isOpen: true, onClose: vi.fn(), onStatusChange: vi.fn() };
    const view = render(<DesktopSettingsModal {...props} initialStatus={status} />);
    add('FAL', 'Temporary', 'session-key');
    view.rerender(<DesktopSettingsModal {...props} initialStatus={buildStatus(['FAL_API_KEY'])} />);
    click('Apply Settings');
    expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [expect.objectContaining({ temporary: true, removed: [] })] });
  });

  it('requires confirmation and Apply before resetting an unreadable group', () => {
    const status = buildStatus();
    status.profiles = { FAL_API_KEY: { fields: ['FAL_API_KEY'], activeId: '', entries: [], mode: 'unreadable' } };
    const saveSettings = vi.fn().mockResolvedValue(buildStatus());
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={status} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click('Reset FAL keys');
    expect(screen.getByText(/permanently remove all saved keys for FAL/)).toBeTruthy();
    click('Reset keys');
    expect(saveSettings).not.toHaveBeenCalled();
    click('Apply Settings');
    expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [{ service: 'FAL_API_KEY', activeId: '', entries: [], removed: [], reset: true }] });
  });

  it('sends only filled fields when applying settings', async () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus(['GEMINI_API_KEY', 'FAL_API_KEY']));
    window.canvaBananaDesktop = { saveSettings };

    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={buildStatus(['GEMINI_API_KEY'])}
        onStatusChange={vi.fn()}
      />
    );

    add('DeepSeek', 'Personal', ' direct-secret ');
    add('FAL', 'Studio', ' fal-secret ');
    click('Apply Settings');
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({
      keyChanges: [
        expect.objectContaining({ service: 'FAL_API_KEY', entries: [expect.objectContaining({ name: 'Studio', values: { FAL_API_KEY: 'fal-secret' } })] }),
        expect.objectContaining({ service: 'DEEPSEEK_API_KEY', entries: [expect.objectContaining({ name: 'Personal', values: { DEEPSEEK_API_KEY: 'direct-secret' } })] }),
      ],
    }));
  });

  it('keeps Ark and upload keys in a single Volcengine entry', () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus());
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={buildStatus()} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add Ark key' })).toBeNull();
    click('Add Volcengine key');
    fill('Key name', 'Main');
    fill('Ark API Key', 'ark');
    fill('Volcengine Access Key', 'access');
    fill('Volcengine Secret Key', 'secret');
    click('Add key');
    click(/Active key for Volcengine/);
    click('Edit Main');
    click('Clear Ark API Key');
    click('Done');
    click(/Active key for Volcengine/);
    click('Edit Main');
    click('Undo clearing Ark API Key');
    click('Done');
    expect(saveSettings).not.toHaveBeenCalled();
    click('Apply Settings');
    expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [expect.objectContaining({
      service: 'ARK_API_KEY', entries: [expect.objectContaining({ name: 'Main', values: {
        ARK_API_KEY: 'ark', VOLCENGINE_ACCESS_KEY: 'access', VOLCENGINE_SECRET_KEY: 'secret',
      } })],
    })] });
  });

  it('can remove only the Ark key while preserving upload credentials', () => {
    const status = buildStatus(['ARK_API_KEY', 'VOLCENGINE_ACCESS_KEY', 'VOLCENGINE_SECRET_KEY']);
    const saveSettings = vi.fn().mockResolvedValue(status);
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={status} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click(/Active key for Volcengine/);
    click('Edit Default');
    click('Clear Ark API Key');
    click('Undo clearing Ark API Key');
    click('Clear Ark API Key');
    click('Done');
    click('Apply Settings');
    expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [expect.objectContaining({
      entries: [{ id: 'default', name: '', values: {}, clearFields: ['ARK_API_KEY'] }],
    })] });
  });

  it('switches and renames existing keys without resending secrets and requires distinct names', async () => {
    const status = buildStatus(['FAL_API_KEY']);
    status.profiles = { FAL_API_KEY: { fields: ['FAL_API_KEY'], activeId: 'one', entries: [
      { id: 'one', name: 'Work', fields: ['FAL_API_KEY'], suffix: '1234' },
      { id: 'two', name: 'Home', fields: ['FAL_API_KEY'], suffix: '4567' },
    ] } };
    const saveSettings = vi.fn().mockResolvedValue(status);
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={status} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click(/Active key for FAL/);
    click('Home');
    click(/Active key for FAL.*Home/);
    click('Edit Home');
    fill('Key name', 'work');
    expect(screen.getByRole('alert')).toBeTruthy();
    fill('Key name', 'Studio');
    click('Done');
    expect(saveSettings).not.toHaveBeenCalled();
    click('Apply Settings');
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [{
      service: 'FAL_API_KEY', activeId: 'two', removed: [],
      entries: [{ id: 'one', name: 'Work' }, { id: 'two', name: 'Studio', values: {} }],
    }] }));
  });

  it('shows the Jimeng Canvas CLI path only in manage mode', () => {
    render(
      <DesktopSettingsModal
        isOpen
        mode="onboarding"
        onClose={vi.fn()}
        initialStatus={buildStatus([])}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.queryByLabelText('Jimeng Canvas CLI Path', { selector: 'input' })).toBeNull();
    cleanup();

    render(
      <DesktopSettingsModal
        isOpen
        mode="manage"
        onClose={vi.fn()}
        initialStatus={buildStatus([])}
        onStatusChange={vi.fn()}
      />
    );

    for (const label of ['TOS Bucket Name', 'TOS Region', 'TokenHub Base URL', 'Jimeng Canvas CLI Path']) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    click('Advanced');
    expect(screen.getByLabelText('TOS Bucket Name')).toBeTruthy();
    expect(screen.getByLabelText('TOS Region')).toBeTruthy();
    expect(screen.getByLabelText('Jimeng Canvas CLI Path', { selector: 'input' })).toBeTruthy();
  });

  it('allows the advanced Jimeng Canvas CLI path to be saved manually', async () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus(['JIMENG_CANVAS_CLI_PATH']));
    window.canvaBananaDesktop = { saveSettings };

    render(
      <DesktopSettingsModal
        isOpen
        mode="manage"
        onClose={vi.fn()}
        initialStatus={buildStatus([])}
        onStatusChange={vi.fn()}
      />
    );

    click('Advanced');
    fireEvent.change(screen.getByLabelText('Jimeng Canvas CLI Path', { selector: 'input' }), { target: { value: ' /usr/local/bin/dreamina-canvas ' } });
    fireEvent.click(screen.getByRole('button', { name: /apply settings/i }));

    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ JIMENG_CANVAS_CLI_PATH: '/usr/local/bin/dreamina-canvas' }));
  });

  it('saves optional TokenHub credentials and advanced base URL settings', async () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus(['TOKENHUB_API_KEY', 'TOKENHUB_BASE_URL']));
    window.canvaBananaDesktop = { saveSettings };

    render(
      <DesktopSettingsModal
        isOpen
        mode="manage"
        onClose={vi.fn()}
        initialStatus={buildStatus([])}
        onStatusChange={vi.fn()}
      />
    );

    add('TokenHub', 'Test', ' tokenhub-secret ');
    click('Advanced');
    fireEvent.change(screen.getByLabelText('TokenHub Base URL', { selector: 'input' }), { target: { value: ' https://tokenhub.example/v1 ' } });
    fireEvent.click(screen.getByRole('button', { name: /apply settings/i }));

    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({
      keyChanges: [expect.objectContaining({ entries: [expect.objectContaining({ values: { TOKENHUB_API_KEY: 'tokenhub-secret' } })] })],
      TOKENHUB_BASE_URL: 'https://tokenhub.example/v1',
    }));
  });

  it('stages a confirmed removal until Apply Settings', async () => {
    const saveSettings = vi.fn().mockResolvedValue(buildStatus());
    window.canvaBananaDesktop = { saveSettings };
    render(<DesktopSettingsModal isOpen initialStatus={buildStatus(['GEMINI_API_KEY'])} onClose={vi.fn()} onStatusChange={vi.fn()} />);
    click(/Active key for Gemini/);
    click('Remove Default');
    click('Remove');
    expect(saveSettings).not.toHaveBeenCalled();
    click('Apply Settings');
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ keyChanges: [{
      service: 'GEMINI_API_KEY', activeId: '', entries: [], removed: ['default'],
    }] }));
  });

  it.each([/apply settings/i, /restart/i])('keeps pending edits if a running node blocks settings changes: %s', async buttonName => {
    const declined = vi.fn().mockResolvedValue({ ...buildStatus(), notApplied: true });
    window.canvaBananaDesktop = { saveSettings: declined, restartServices: declined };
    const onStatusChange = vi.fn();
    const onClose = vi.fn();
    render(<DesktopSettingsModal isOpen onClose={onClose} initialStatus={buildStatus()} onStatusChange={onStatusChange} />);
    add('Gemini', 'Work', 'typed');
    click(buttonName);
    expect(await screen.findByText('Nothing was changed, because a node is still running.')).toBeTruthy();
    expect(declined).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Active key for Gemini.*Work/ })).toBeTruthy();
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('discards pending keys when closed and supports undo before clearing an advanced field', async () => {
    const status = buildStatus(['TOS_REGION']);
    const saveSettings = vi.fn().mockResolvedValue(status);
    window.canvaBananaDesktop = { saveSettings };
    const props = { initialStatus: status, onClose: vi.fn(), onStatusChange: vi.fn() };
    const view = render(<DesktopSettingsModal {...props} isOpen />);
    add('FAL', 'Studio', 'dummy');
    click('Cancel');
    expect(props.onClose).toHaveBeenCalled();
    view.rerender(<DesktopSettingsModal {...props} isOpen={false} />);
    view.rerender(<DesktopSettingsModal {...props} isOpen />);
    expect(screen.queryByText('Studio')).toBeNull();
    click('Advanced');
    click('Clear TOS Region');
    click('Undo clearing TOS Region');
    click('Clear TOS Region');
    expect(saveSettings).not.toHaveBeenCalled();
    click('Apply Settings');
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ clearFields: ['TOS_REGION'] }));
  });

  it('warns when keys cannot be stored securely or unlocked', () => {
    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={{
          ...buildStatus(['GEMINI_API_KEY']),
          profiles: { FAL_API_KEY: { fields: ['FAL_API_KEY'], activeId: '', entries: [], mode: 'unreadable' } },
          secretStorage: { state: 'sessionOnly', unreadableKeys: ['FAL_API_KEY'], migrationPending: true },
        }}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByText(/kept only until you quit/i)).toBeTruthy();
    expect(screen.getByText(/could not be moved to secure storage/i)).toBeTruthy();
    expect(screen.getByText(/could not be unlocked/i)).toBeTruthy();
    expect(screen.getByText('Re-enter')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Reset FAL keys' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows no storage warnings when keys are encrypted', () => {
    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={{
          ...buildStatus(['GEMINI_API_KEY']),
          secretStorage: { state: 'encrypted', unreadableKeys: [], migrationPending: false },
        }}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('Re-enter')).toBeNull();
  });

  it('reports a secure storage read failure even when no key names are available', () => {
    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={{
          ...buildStatus([]),
          secretStorage: { state: 'encrypted', unreadableKeys: [], migrationPending: false, storeReadFailed: true },
        }}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByRole('status').textContent).toMatch(/secure storage file could not be read/i);
  });

  it('explains session-only keys when secure storage works but a save failed', () => {
    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={{
          ...buildStatus(['FAL_API_KEY']),
          secretStorage: { state: 'sessionOnly', encryptionAvailable: true, sessionOnlyKeys: ['FAL_API_KEY'], unreadableKeys: [], lockedKeys: [], migrationPending: false },
        }}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByText(/could not be saved securely/i)).toBeTruthy();
    expect(screen.getByText('Session only')).toBeTruthy();
    expect(screen.queryByText(/unavailable on this system/i)).toBeNull();
  });

  it('marks keys locked when secure storage is unavailable', () => {
    render(
      <DesktopSettingsModal
        isOpen
        onClose={vi.fn()}
        initialStatus={{
          ...buildStatus([]),
          secretStorage: { state: 'sessionOnly', unreadableKeys: [], lockedKeys: ['ARK_API_KEY'], migrationPending: false },
        }}
        onStatusChange={vi.fn()}
      />
    );

    expect(screen.getByText(/are locked because secure storage is unavailable/i)).toBeTruthy();
    expect(screen.getByText('Locked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset Volcengine keys' })).toBeNull();
  });
});
