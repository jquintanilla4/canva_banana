import { describe, expect, it, vi } from 'vitest';
import { resolveHappyWanSettings, type HappyWanSettings } from '../happyWanConfig';
import { buildHappyWanControls } from '../promptBar/happyWanControls';

describe('HappyWan output pickers', () => {
  it.each([
    { action: 'generate', aspectRatio: '9:16', duration: '8', aspectDisabled: false, durationDisabled: false },
    { action: 'edit', aspectRatio: 'source', duration: 'source', aspectDisabled: true, durationDisabled: true },
    { action: 'extend', aspectRatio: 'source', duration: '8', aspectDisabled: true, durationDisabled: false },
  ] satisfies ReadonlyArray<{
    action: HappyWanSettings['action'];
    aspectRatio: string;
    duration: string;
    aspectDisabled: boolean;
    durationDisabled: boolean;
  }>)('keeps both pickers visible for $action', ({ action, aspectRatio, duration, aspectDisabled, durationDisabled }) => {
    const update = vi.fn();
    const settings = resolveHappyWanSettings({ action, aspectRatio: '9:16', duration: 8 });
    const controls = buildHappyWanControls(settings, update, false);
    expect(controls).toHaveLength(4);
    expect(controls.some(control => control.id.endsWith('-provider'))).toBe(false);
    const aspect = controls.find(control => control.id === 'happy-wan-aspect-ratio');
    const length = controls.find(control => control.id === 'happy-wan-duration');
    expect(aspect).toMatchObject({ value: aspectRatio, disabled: aspectDisabled });
    expect(length).toMatchObject({ value: duration, disabled: durationDisabled });
    expect(aspect?.options).toContainEqual(expect.objectContaining({ value: aspectRatio }));
    expect(length?.options).toContainEqual(expect.objectContaining({ value: duration }));

    aspect?.onChange('16:9');
    length?.onChange('auto');
    expect(update.mock.calls).toEqual([
      ...(!aspectDisabled ? [[{ aspectRatio: '16:9' }]] : []),
      ...(!durationDisabled ? [[{ duration: null }]] : []),
    ]);
  });
});
