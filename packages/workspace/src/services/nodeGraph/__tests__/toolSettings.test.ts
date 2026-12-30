import { describe, expect, it } from 'vitest';
import { formatMessage, type Translate } from '../../../../../localization/index.mjs';
import { createToolSettings, MEDIA_TOOLS } from '../mediaTools';
import { getToolOutputSize, resolveCropPixels } from '../toolGeometry';
import { applyToolControl, describeToolSettings, formatClipTime, listToolControls, listToolNotes, moveTrimEdge, turnBy, type ToolInput } from '../toolSettings';
import type { MediaToolSettings, MediaToolSettingsOf } from '../types';
import { item } from './fixtures';

const t: Translate = (key, values) => formatMessage('en', key, values);
const WIDE: ToolInput = { width: 1920, height: 1080 };
const CLIP: ToolInput = { ...WIDE, duration: 8 };
const valuesOf = (settings: MediaToolSettings, input?: ToolInput) => Object.fromEntries(listToolControls(settings, input).map(({ id, value }) => [id, value]));
const apply = (settings: MediaToolSettings, id: string, value: string, input?: ToolInput): MediaToolSettings => {
  const result = applyToolControl(settings, id, value, input);
  if (result.ok === false) throw new Error(result.reason);
  return result.settings;
};
const crop = createToolSettings('crop');

describe('tool settings', () => {
  it('are listed for every tool, with a value each control accepts', () => {
    expect(MEDIA_TOOLS.map(tool => [tool, ...listToolControls(createToolSettings(tool), CLIP).map(({ id }) => id)])).toEqual([
      ['crop', 'aspect', 'x', 'y', 'width', 'height'], ['resize', 'mode', 'percent'], ['rotate', 'degrees', 'flipHorizontal', 'flipVertical'],
      ['captureFrame', 'at'], ['trim', 'start', 'end'], ['extractAudio'],
    ]);
    MEDIA_TOOLS.forEach(tool => listToolControls(createToolSettings(tool), CLIP).forEach(({ id, value }) => {
      expect(applyToolControl(createToolSettings(tool), id, value, CLIP)).toMatchObject({ ok: true });
    }));
  });

  it('show a crop in pixels of the input, and in percent without one', () => {
    const settings: MediaToolSettings = { ...crop, rect: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 } };
    expect(valuesOf(settings, WIDE)).toEqual({ aspect: 'free', x: '480', y: '540', width: '960', height: '270' });
    expect(valuesOf(settings)).toEqual({ aspect: 'free', x: '25', y: '50', width: '50', height: '25' });
    expect(listToolControls(settings)[1]).toMatchObject({ unit: 'percent', max: 50 });
  });

  it('centre the largest box of a chosen ratio', () => {
    const wide = apply({ ...crop, rect: { x: 0, y: 0, width: 0.1, height: 0.1 } }, 'aspect', '1:1', WIDE);
    expect(valuesOf(wide, WIDE)).toEqual({ aspect: '1:1', x: '420', y: '0', width: '1080', height: '1080' });
    expect(valuesOf(apply(wide, 'aspect', 'free', WIDE), WIDE)).toMatchObject({ aspect: 'free', x: '420', width: '1080' });
  });

  it('crop to the typed pixels, keeping a locked ratio', () => {
    const typed = ['width', 'height', 'x', 'y'].reduce((settings, id, index) => apply(settings, id, ['333', '217', '101', '57'][index], WIDE), crop as MediaToolSettings);
    expect(typed.tool === 'crop' && resolveCropPixels(typed, WIDE)).toEqual({ x: 101, y: 57, width: 333, height: 217 });
    const locked = apply(apply(crop, 'aspect', '16:9', WIDE), 'height', '540', WIDE);
    expect(getToolOutputSize(locked, WIDE)).toEqual({ width: 960, height: 540 });
  });

  it('keep the height that was shown when the ratio is unlocked', () => {
    const exact: MediaToolSettings = { ...createToolSettings('resize'), mode: 'exact', width: 960, height: 5, keepRatio: true };
    expect(listToolControls(exact, WIDE)[2]).toMatchObject({ id: 'height', value: '540', isReadOnly: true });
    expect(applyToolControl(exact, 'height', '20', WIDE)).toEqual({ ok: false, reason: 'read_only' });
    expect(apply(exact, 'keepRatio', 'off', WIDE)).toMatchObject({ keepRatio: false, width: 960, height: 540 });
    expect(listToolControls(exact)[2]).toMatchObject({ value: '', emptyLabelKey: 'nodes.tool.auto' });
  });

  it('refuse what is not allowed and say what is', () => {
    expect(applyToolControl(crop, 'nope', '1')).toEqual({ ok: false, reason: 'unknown_control' });
    expect(applyToolControl(crop, 'aspect', '5:1')).toMatchObject({ reason: 'invalid_value', allowed: expect.arrayContaining(['16:9']) });
    expect(applyToolControl(createToolSettings('resize'), 'percent', '900')).toEqual({ ok: false, reason: 'invalid_value', min: 1, max: 400 });
    expect(applyToolControl(createToolSettings('rotate'), 'flipVertical', 'yes')).toMatchObject({ allowed: ['on', 'off'] });
    expect(applyToolControl({ tool: 'trim', start: 4, end: null }, 'end', '2', CLIP)).toMatchObject({ reason: 'invalid_value', min: 4.1, max: 8 });
    expect(applyToolControl({ tool: 'trim', start: 4, end: 6 }, 'start', '', CLIP)).toMatchObject({ reason: 'invalid_value' });
  });

  it('read a comma as a decimal point and an empty end as the whole rest', () => {
    const trim = createToolSettings('trim');
    expect(apply(trim, 'start', '1,5', CLIP)).toMatchObject({ start: 1.5 });
    expect(apply({ ...trim, end: 4 }, 'end', ' ', CLIP)).toMatchObject({ end: null });
  });

  it('turn by quarters within half a turn either way', () => {
    const rotate = (degrees: number): MediaToolSettingsOf<'rotate'> => ({ ...createToolSettings('rotate'), degrees });
    expect([turnBy(rotate(90), 90).degrees, turnBy(rotate(180), 90).degrees, turnBy(rotate(-90), -90).degrees, turnBy(rotate(0), -90).degrees]).toEqual([180, -90, 180, -90]);
  });

  it('keep the trim thumbs apart and in the clip', () => {
    const whole = { start: 0, end: null };
    expect(moveTrimEdge(whole, 'start', 3, 8)).toEqual({ start: 3, end: null });
    expect(moveTrimEdge(whole, 'start', 99, 8)).toEqual({ start: 7.9, end: null });
    expect(moveTrimEdge({ start: 3, end: 5 }, 'start', 6, 8)).toEqual({ start: 4.9, end: 5 });
    expect(moveTrimEdge({ start: 3, end: 5 }, 'end', 1, 8)).toEqual({ start: 3, end: 3.1 });
    expect(moveTrimEdge({ start: 3, end: 5 }, 'end', 8.1, 8.04)).toEqual({ start: 3, end: null });
  });

  it('are described in a few words', () => {
    const describe = (settings: MediaToolSettings, input?: ToolInput) => describeToolSettings(settings, t, input).join(' · ');
    expect(describe({ ...crop, aspect: '16:9' }, WIDE)).toBe('16:9 · 1920 × 1080');
    expect(describe({ ...crop, aspect: '16:9' })).toBe('16:9');
    expect(describe(crop)).toBe('');
    expect(describe(createToolSettings('resize'))).toBe('50%');
    expect(describe({ ...createToolSettings('rotate'), flipVertical: true })).toBe('90° · flipped');
    expect(describe({ tool: 'captureFrame', at: 'time', seconds: 3 })).toBe('At 0:03');
    expect(describe({ tool: 'trim', start: 2, end: 7 })).toBe('0:02 to 0:07');
    expect(describe({ tool: 'trim', start: 0, end: null })).toBe('');
    expect([formatClipTime(0.5), formatClipTime(59.999), formatClipTime(125.25)]).toEqual(['0:00.5', '1:00', '2:05.25']);
  });

  it('note only what is true of the input', () => {
    const clip = Object.assign({}, item('clip', { mediaType: 'video' }), { videoDuration: 5 });
    const turned = Object.assign({}, item('photo'), { rotation: 1 });
    const gif = Object.assign({}, item('gif'), { file: new File([], 'a.gif', { type: 'image/gif' }) });
    const full = Object.assign({}, item('full'), { rotation: Math.PI * 2 });
    expect([listToolNotes(crop, turned), listToolNotes(crop, gif), listToolNotes(crop, full), listToolNotes(crop, undefined)]).toEqual([['turned'], ['gif'], [], []]);
    expect(listToolNotes({ tool: 'trim', start: 0, end: 9 }, clip)).toEqual(['endCut']);
    expect(listToolNotes({ tool: 'trim', start: 8.5, end: 9 }, clip)).toEqual([]);
    expect(listToolNotes({ tool: 'trim', start: 0, end: 5 }, clip)).toEqual([]);
    expect(listToolNotes({ tool: 'captureFrame', at: 'time', seconds: 9 }, clip)).toEqual(['pastEnd']);
    expect(listToolNotes({ tool: 'captureFrame', at: 'last', seconds: 9 }, clip)).toEqual([]);
  });
});
