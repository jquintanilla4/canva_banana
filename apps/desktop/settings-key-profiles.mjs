import { SECRET_DESKTOP_SETTING_KEYS, extractPlaintextSecrets, splitDotenvRecords } from './settings-env.mjs';

const volcengine = ['ARK_API_KEY', 'VOLCENGINE_ACCESS_KEY', 'VOLCENGINE_SECRET_KEY'];
export const services = new Map(SECRET_DESKTOP_SETTING_KEYS.filter(key => !volcengine.slice(1).includes(key))
  .map(key => [key, key === 'ARK_API_KEY' ? volcengine : [key]]));

const validate = valid => {
  if (!valid) throw new Error('Invalid or outdated key selection.');
};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const cleanValues = (fields, values) => {
  validate(isRecord(values));
  const entries = Object.entries(values);
  validate(entries.every(([key, value]) => fields.includes(key) && typeof value === 'string' && value.trim() && !/[\r\n\0]/.test(value)));
  return Object.fromEntries(entries.map(([key, value]) => [key, value.trim()]));
};

const validateProfile = ({ id, name }) => {
  validate(typeof id === 'string' && /^[a-z0-9-]{1,64}$/i.test(id));
  validate(typeof name === 'string' && name.length <= 64 && name.trim() === name && !/[\r\n\0]/.test(name));
};

export const parseProfile = (service, stored, devValues) => {
  const fields = services.get(service);
  const { activeId, entries } = stored;
  validate(fields && Array.isArray(entries) && entries.some(entry => entry.id === activeId));
  validate(new Set(entries.map(entry => entry.id)).size === entries.length);
  return {
    activeId,
    entries: entries.map(entry => {
      validateProfile(entry);
      const values = devValues && entry.id === activeId
        ? Object.fromEntries(fields.filter(key => devValues[key]).map(key => [key, devValues[key]]))
        : cleanValues(fields, entry.values);
      validate(Object.keys(values).length);
      return { id: entry.id, name: entry.name, values };
    }),
  };
};

export const activeValues = group => group?.entries.find(entry => entry.id === group.activeId)?.values ?? {};

export const keyGroups = ({ values, profiles = {}, sessions = {}, shell = new Set(), storage = {} }) =>
  Object.fromEntries([...services].map(([service, fields]) => {
    const empty = { activeId: '', entries: [] };
    if (fields.some(key => shell.has(key))) return [service, { ...empty, mode: 'shell' }];
    if (sessions[service]) return [service, { ...sessions[service], mode: 'session' }];
    if (storage.storeReadFailed || fields.some(key => storage.lockedKeys?.includes(key))) {
      return [service, { ...empty, mode: 'locked' }];
    }
    if (profiles[service] === null || fields.some(key => storage.unreadableKeys?.includes(key))) {
      return [service, { ...empty, mode: 'unreadable' }];
    }
    if (profiles[service]) return [service, profiles[service]];
    const legacy = Object.fromEntries(fields.filter(key => values[key]?.trim()).map(key => [key, values[key].trim()]));
    return [service, Object.keys(legacy).length
      ? { activeId: 'default', entries: [{ id: 'default', name: '', values: legacy }] }
      : empty];
  }));

export const describeKeyProfiles = groups => Object.fromEntries(Object.entries(groups).map(([service, group]) => [
  service, {
    fields: services.get(service),
    activeId: group.activeId,
    mode: group.mode,
    entries: group.entries.map(({ id, name, values }) => {
      const value = values[service] ?? '';
      return { id, name, fields: Object.keys(values), suffix: value.length >= 12 ? value.slice(-4) : '' };
    }),
  },
]));

export const planKeyChanges = (groups, changes) => {
  validate(Array.isArray(changes));
  const profiles = {};
  const sessions = {};
  for (const { service, activeId, entries, removed, temporary, reset } of changes) {
    const fields = services.get(service);
    validate(fields && !Object.hasOwn(profiles, service) && !Object.hasOwn(sessions, service));
    validate(Array.isArray(entries) && Array.isArray(removed));
    const current = groups[service];
    validate(current.mode !== 'shell');
    if (reset) {
      validate(current.mode === 'unreadable' && !entries.length && !removed.length);
      profiles[service] = null;
      continue;
    }
    validate(Boolean(temporary) === Boolean(current.mode));
    const previous = new Map(current.entries.map(entry => [entry.id, entry]));
    const names = new Set();
    for (const id of removed) validate(previous.delete(id));
    const next = entries.map(entry => {
      validateProfile(entry);
      const { id, name } = entry;
      const existing = previous.get(id);
      validate((name || existing?.name === '') && !names.has(name.toLowerCase()));
      names.add(name.toLowerCase());
      const values = { ...existing?.values, ...cleanValues(fields, entry.values ?? {}) };
      for (const field of entry.clearFields ?? []) {
        validate(fields.includes(field));
        delete values[field];
      }
      validate(Object.keys(values).length);
      previous.delete(id);
      return { id, name, values };
    });
    validate(!previous.size && new Set(next.map(entry => entry.id)).size === next.length);
    const active = next.find(entry => entry.id === activeId);
    validate(active || !next.length);
    const target = temporary ? sessions : profiles;
    target[service] = active ? { activeId, entries: next } : null;
  }
  const hasRemovals = changes.some(change => !change.temporary && (change.reset || change.removed.length || change.entries.some(entry => entry.clearFields?.length)));
  return { profiles, sessions, hasRemovals };
};

export const profileValues = profiles => Object.fromEntries(Object.entries(profiles).flatMap(([service, group]) => {
  const values = activeValues(group);
  return services.get(service).map(field => [field, values[field] ?? '']);
}));

export const mergeProfiles = (stored, changes) => {
  const next = { ...stored };
  for (const [service, value] of Object.entries(changes)) {
    if (value === null) delete next[service];
    else next[service] = value;
  }
  return next;
};

const prefix = '# canva-banana-key-profiles ';

const devMetadata = content => {
  const record = splitDotenvRecords(content).find(line => line.startsWith(prefix));
  if (!record) return {};
  const stored = JSON.parse(record.slice(prefix.length));
  validate(isRecord(stored));
  return stored;
};

export const readDevProfiles = (content, secrets = extractPlaintextSecrets(content).secrets) => {
  const stored = devMetadata(content);
  return Object.fromEntries(Object.entries(stored).map(([service, group]) => {
    try {
      return [service, parseProfile(service, group, secrets)];
    } catch {
      return [service, null];
    }
  }));
};

export const planDevProfiles = (content, changes, values, shell) => {
  const { secrets } = extractPlaintextSecrets(content, { includeEmpty: true });
  const stored = readDevProfiles(content, secrets);
  const groups = keyGroups({ profiles: stored, values: { ...values, ...secrets }, shell });
  const { profiles, sessions } = planKeyChanges(groups, changes);
  validate(!Object.keys(sessions).length);
  return { profiles: mergeProfiles(stored, profiles), updates: profileValues(profiles) };
};

export const writeDevProfiles = (content, profiles) => {
  const rest = splitDotenvRecords(content).filter(line => !line.startsWith(prefix)).join('');
  if (!Object.keys(profiles).length) return rest;
  const original = devMetadata(content);
  const metadata = Object.fromEntries(Object.entries(profiles).map(([service, group]) => [service, group === null ? original[service] : {
    activeId: group.activeId,
    entries: group.entries.map(entry => entry.id === group.activeId ? { id: entry.id, name: entry.name } : entry),
  }]));
  return rest + (rest && !rest.endsWith('\n') ? '\n' : '') + prefix + JSON.stringify(metadata) + '\n';
};
