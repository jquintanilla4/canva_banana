import type { Translate } from '../../../../localization/index.mjs';
import type {
  DesktopAdvancedKey, DesktopKeyGroup, DesktopKeyProfile, DesktopKeyService, DesktopSettingValues,
  DesktopSettingsKey, DesktopSettingsPayload, DesktopSettingsStatus,
} from '../../services/runtimeConfig';

const providers = {
  GEMINI_API_KEY: 'settings.provider.gemini',
  FAL_API_KEY: 'settings.provider.fal',
  QIANWEN_API_KEY: 'settings.provider.qianwen',
  MOONSHOT_API_KEY: 'settings.provider.moonshot',
  OPENROUTER_API_KEY: 'settings.provider.openrouter',
  DEEPSEEK_API_KEY: 'settings.provider.deepseek',
  TOKENHUB_API_KEY: 'settings.provider.tokenhub',
  ARK_API_KEY: 'settings.provider.volcengine',
} as const satisfies Record<DesktopKeyService, string>;

export const services = Object.keys(providers) as DesktopKeyService[];
export const serviceName = (service: DesktopKeyService, t: Translate) => t(providers[service]);

export const keyLabel = (field: DesktopSettingsKey, t: Translate) => {
  switch (field) {
    case 'VOLCENGINE_ACCESS_KEY': return t('settings.volcAccessKey');
    case 'VOLCENGINE_SECRET_KEY': return t('settings.volcSecretKey');
    case 'ARK_API_KEY': return t('settings.apiKey', { provider: t('settings.provider.ark') });
    case 'QIANWEN_API_KEY': return t('settings.qianwenApiKey');
    case 'TOS_BUCKET_NAME': return t('settings.tosBucket');
    case 'TOS_REGION': return t('settings.tosRegion');
    case 'TOKENHUB_BASE_URL': return t('settings.tokenhubUrl');
    case 'JIMENG_CANVAS_CLI_PATH': return t('settings.jimengPath');
    default: return t('settings.apiKey', { provider: serviceName(field, t) });
  }
};

export type DraftKey = DesktopKeyProfile & { values?: DesktopSettingValues; clearFields?: DesktopSettingsKey[]; added?: boolean };
export type KeyGroup = Omit<DesktopKeyGroup, 'entries'> & { entries: DraftKey[]; removed?: string[]; reset?: true };
export type KeyDrafts = Partial<Record<DesktopKeyService, KeyGroup>>;
export type KeyAction = { service: DesktopKeyService } & (
  | { kind: 'add' | 'reset' }
  | { kind: 'edit' | 'remove'; entry: DraftKey }
);

export const savedGroup = (status: DesktopSettingsStatus | null, service: DesktopKeyService): KeyGroup => {
  return status?.profiles?.[service] ?? { activeId: '', entries: [], fields: [service] };
};

export const defaultKeyName = (group: KeyGroup, t: Translate) => {
  const label = t('settings.defaultKey');
  const names = new Set(group.entries.map(entry => entry.name.toLowerCase()));
  let name = label;
  for (let index = 2; names.has(name.toLowerCase()); index++) name = label + ' (' + index + ')';
  return name;
};

export const removeKey = (group: KeyGroup, id: string): KeyGroup => {
  const entries = group.entries.filter(entry => entry.id !== id);
  const removed = group.entries.find(entry => entry.id === id)?.added ? group.removed : [...group.removed ?? [], id];
  return { ...group, entries, removed, activeId: group.activeId === id ? entries[0]?.id ?? '' : group.activeId };
};

export const updateKey = (group: KeyGroup, name: string, values: DesktopSettingValues, cleared: DesktopSettingsKey[], previous?: DraftKey): KeyGroup => {
  const fields = Object.keys(values) as DesktopSettingsKey[];
  const entry: DraftKey = {
    id: previous?.id ?? crypto.randomUUID(),
    name,
    added: previous ? previous.added : true,
    fields: [...new Set([...previous?.fields ?? [], ...fields])],
    suffix: fields.length || cleared.length ? '' : previous?.suffix ?? '',
    values: { ...previous?.values, ...values },
    clearFields: cleared.length ? cleared : undefined,
  };
  return previous
    ? { ...group, entries: group.entries.map(item => item.id === entry.id ? entry : item) }
    : { ...group, activeId: entry.id, entries: [...group.entries, entry] };
};

export const settingsPayload = (
  drafts: KeyDrafts, advanced: DesktopSettingValues, clears: DesktopSettingsKey[],
): DesktopSettingsPayload => {
  const payload: DesktopSettingsPayload = {};
  const changes = services.flatMap(service => {
    const next = drafts[service];
    if (!next) return [];
    const removed = next.removed ?? [];
    if (!next.reset && !removed.length && !next.entries.length) return [];
    const entries = next.entries.map(({ id, name, values, clearFields }) => {
      if (!clearFields) return { id, name, ...(values && { values }) };
      const kept = { ...values };
      for (const field of clearFields) delete kept[field];
      return { id, name, values: kept, clearFields };
    });
    return [{
      service, activeId: next.activeId, entries, removed,
      ...(next.reset ? { reset: true as const } : next.mode && { temporary: true as const }),
    }];
  });
  if (changes.length) payload.keyChanges = changes;
  if (clears.length) payload.clearFields = clears;
  for (const key of Object.keys(advanced) as DesktopAdvancedKey[]) {
    const value = advanced[key]?.trim();
    if (value) payload[key] = value;
  }
  return payload;
};
