const without = (keys, removed) => keys.filter(key => !removed.includes(key));

const union = (keys, added) => [...new Set([...keys, ...added])];

export const createSecretStorageState = ({
  managed = false,
  encryptionAvailable = false,
  unreadableKeys = [],
  lockedKeys = [],
  migrationPending = false,
  storeReadFailed = false,
} = {}) => ({
  managed,
  encryptionAvailable,
  unreadableKeys: [...unreadableKeys],
  lockedKeys: [...lockedKeys],
  sessionOnlyKeys: [],
  migrationPending,
  storeReadFailed,
});

const resolveStorageMode = (state) => {
  if (!state.managed) {
    return 'plaintextFile';
  }
  return state.encryptionAvailable && state.sessionOnlyKeys.length === 0 ? 'encrypted' : 'sessionOnly';
};

export const describeSecretStorageState = (state) => ({
  state: resolveStorageMode(state),
  encryptionAvailable: state.encryptionAvailable,
  sessionOnlyKeys: [...state.sessionOnlyKeys],
  unreadableKeys: [...state.unreadableKeys],
  lockedKeys: [...state.lockedKeys],
  migrationPending: state.migrationPending,
  storeReadFailed: state.storeReadFailed,
});

export const withSavedSecrets = (state, keys, { persisted, encryptionAvailable }) => ({
  ...state,
  encryptionAvailable,
  unreadableKeys: without(state.unreadableKeys, keys),
  lockedKeys: persisted ? without(state.lockedKeys, keys) : state.lockedKeys,
  sessionOnlyKeys: persisted ? without(state.sessionOnlyKeys, keys) : union(state.sessionOnlyKeys, keys),
});

export const withClearedSecrets = (state, keys) => ({
  ...state,
  unreadableKeys: without(state.unreadableKeys, keys),
  lockedKeys: without(state.lockedKeys, keys),
  sessionOnlyKeys: without(state.sessionOnlyKeys, keys),
});

export const withReloadedSecrets = (state, { unreadableKeys, lockedKeys, recoveredKeys = [], storeReadFailed = false }) => ({
  ...state,
  unreadableKeys: union(without(state.unreadableKeys, recoveredKeys), unreadableKeys),
  lockedKeys: storeReadFailed ? state.lockedKeys : [...lockedKeys],
  storeReadFailed,
});

export const withMigrationPending = (state, migrationPending) => ({ ...state, migrationPending });
