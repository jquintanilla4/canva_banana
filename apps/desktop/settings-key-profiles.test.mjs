import { describe, expect, it } from 'vitest';
import { describeKeyProfiles, keyGroups, mergeProfiles, planDevProfiles, planKeyChanges, profileValues, readDevProfiles, writeDevProfiles } from './settings-key-profiles.mjs';
import { splitDotenvRecords, parseDotenvEntry, updateDesktopSettingLines } from './settings-env.mjs';

const service = 'FAL_API_KEY';
const env = { [service]: 'original-secret-1234' };
const original = { id: 'default', name: 'Studio' };
const second = { id: 'second', name: 'Personal', values: { [service]: 'private-secret-5678' } };
const change = { service, activeId: 'second', entries: [original, second], removed: [] };

const plan = (values, profiles, changes) => planKeyChanges(keyGroups({ values, profiles }), changes);
const describeProfiles = (values, profiles) => describeKeyProfiles(keyGroups({ values, profiles }));

describe('desktop key profiles', () => {
  it('preserves existing keys, redacts credentials, switches and removes without a renderer round trip for secrets', () => {
    expect(describeProfiles(env, {})[service].entries).toEqual([{ id: 'default', name: '', fields: [service], suffix: '1234' }]);
    const first = plan(env, {}, [change]);
    expect(profileValues(first.profiles)).toEqual(second.values);
    const status = describeProfiles({}, first.profiles)[service];
    expect(JSON.stringify(status)).not.toContain('secret');
    expect(status.entries.map(item => item.name)).toEqual(['Studio', 'Personal']);
    const switched = plan({}, first.profiles, [{ ...change, activeId: 'default', entries: status.entries }]);
    expect(profileValues(switched.profiles)).toEqual(env);
    const kept = plan(env, switched.profiles, [{ ...change, entries: [status.entries[1]], removed: ['default'] }]);
    expect(profileValues(kept.profiles)).toEqual(second.values);
    expect(kept.hasRemovals).toBe(true);
    expect(JSON.stringify(kept.profiles)).not.toContain('original');
    const empty = plan({}, kept.profiles, [{ ...change, entries: [], removed: ['second'] }]);
    expect(profileValues(empty.profiles)).toEqual({ [service]: '' });
    expect(mergeProfiles(kept.profiles, empty.profiles)).toEqual({});
  });

  it('switches Ark, access and secret together without borrowing fields from another account', () => {
    const volc = { ARK_API_KEY: 'ark', VOLCENGINE_ACCESS_KEY: 'access', VOLCENGINE_SECRET_KEY: 'secret' };
    const partial = { ...second, values: { ARK_API_KEY: 'ark2' } };
    const add = { ...change, service: 'ARK_API_KEY', entries: [original, partial] };
    const first = plan(volc, {}, [add]);
    const selected = profileValues(first.profiles);
    expect(selected).toEqual({ ARK_API_KEY: 'ark2', VOLCENGINE_ACCESS_KEY: '', VOLCENGINE_SECRET_KEY: '' });
    const file = writeDevProfiles(updateDesktopSettingLines('', selected), first.profiles);
    expect(file).toContain('VOLCENGINE_ACCESS_KEY=""');
    expect(readDevProfiles(file)).toEqual(first.profiles);
    const entries = describeProfiles({}, first.profiles).ARK_API_KEY.entries;
    expect(profileValues(plan({}, first.profiles, [{ ...add, entries, activeId: 'default' }]).profiles)).toEqual(volc);
  });

  it('rejects a stale rename after an explicit blank and clears upload fields independently', () => {
    expect(() => planDevProfiles('FAL_API_KEY=""', [change], env)).toThrow();
    const values = { ARK_API_KEY: 'ark', VOLCENGINE_ACCESS_KEY: 'uploads', VOLCENGINE_SECRET_KEY: 'secret' };
    const selected = plan(values, {}, [{
      service: 'ARK_API_KEY', activeId: 'default', entries: [{ ...original, clearFields: ['ARK_API_KEY'] }], removed: [],
    }]);
    expect(profileValues(selected.profiles)).toEqual({ ...values, ARK_API_KEY: '' });
    expect(selected.hasRemovals).toBe(true);
  });

  it('keeps a manually rotated development secret when renaming a profile', () => {
    const { profiles } = plan(env, {}, [change]);
    const input = writeDevProfiles(updateDesktopSettingLines('', second.values), profiles);
    const rotated = input.replace('private-secret-5678', 'rotated-key');
    const rename = { ...change, entries: [original, { id: 'second', name: 'New name' }] };
    const result = planDevProfiles(rotated, [rename], second.values);
    expect(result.updates).toEqual({ [service]: 'rotated-key' });
    expect(JSON.stringify(result.profiles)).not.toContain('private-secret-5678');
  });

  it('retains inaccessible metadata until an explicit reset', () => {
    const { profiles } = plan(env, {}, [change]);
    const broken = writeDevProfiles('', profiles);
    expect(readDevProfiles(broken)[service]).toBeNull();
    const other = { ...second, values: { GEMINI_API_KEY: 'different' } };
    const result = planDevProfiles(broken, [{ ...change, service: 'GEMINI_API_KEY', entries: [other] }], {});
    const saved = writeDevProfiles(broken, result.profiles);
    expect(readDevProfiles(updateDesktopSettingLines(saved, second.values))[service]).toEqual(profiles[service]);
  });

  it('keeps extra development credentials out of the environment and preserves unrelated lines', () => {
    const { profiles } = plan(env, {}, [change]);
    const input = updateDesktopSettingLines('OTHER=value\n', profileValues(profiles));
    const written = writeDevProfiles(input, profiles);
    expect(readDevProfiles(written)).toEqual(profiles);
    expect(splitDotenvRecords(written).map(parseDotenvEntry).filter(Boolean)).toEqual([
      { key: 'OTHER', value: 'value' }, { key: service, value: second.values[service] },
    ]);
    expect(writeDevProfiles(written, {})).toBe(input);
  });

  it('rejects stale removals, duplicate names, unknown services and misplaced values', () => {
    for (const invalid of [
      { entries: [second] }, { entries: [original, { ...second, name: 'studio' }] },
      { service: 'OTHER' }, { activeId: 'missing' }, { entries: [original, { ...second, values: { ARK_API_KEY: 'oops' } }] },
    ]) expect(() => plan(env, {}, [{ ...change, ...invalid }])).toThrow();
  });

  it('rejects edits under shell overrides and never copies a runtime override into storage', () => {
    const { profiles } = plan(env, {}, [change]);
    const values = { [service]: 'shell-only' };
    const groups = keyGroups({ values, profiles, shell: new Set([service]) });
    expect(() => planKeyChanges(groups, [change])).toThrow();
    const entries = describeProfiles(values, profiles)[service].entries;
    const switched = plan(values, profiles, [{ ...change, entries, activeId: 'default' }]);
    expect(JSON.stringify(switched)).not.toContain('shell-only');
    expect(profileValues(switched.profiles)).toEqual(env);
  });

  it('keeps temporary upload credentials isolated during a reload and rejects stale replacements', () => {
    const storage = { storeReadFailed: true };
    const upload = { ...second, values: { VOLCENGINE_ACCESS_KEY: 'temporary' } };
    const draft = { ...change, service: 'ARK_API_KEY', entries: [upload], temporary: true };
    const { sessions, profiles } = planKeyChanges(keyGroups({ values: {}, storage }), [draft]);
    expect(profiles).toEqual({});
    const values = { ARK_API_KEY: 'recovered' };
    const restored = keyGroups({ values, sessions, storage: { lockedKeys: [service] } });
    expect(profileValues({ ARK_API_KEY: restored.ARK_API_KEY })).toEqual({
      ARK_API_KEY: '', VOLCENGINE_ACCESS_KEY: 'temporary', VOLCENGINE_SECRET_KEY: '',
    });
    expect(() => planKeyChanges(keyGroups({ values }), [draft])).toThrow();
    expect(() => plan(values, {}, [{ ...draft, temporary: false }])).toThrow();
  });

  it('resets only a confirmed unreadable group', () => {
    const groups = keyGroups({ values: env, storage: { unreadableKeys: [service] } });
    const reset = { ...change, entries: [], reset: true };
    expect(planKeyChanges(groups, [reset]).profiles).toEqual({ [service]: null });
    expect(() => planKeyChanges(groups, [change])).toThrow();
    expect(() => plan(env, {}, [reset])).toThrow();
  });
});
