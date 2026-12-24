import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import type { CanvasImage } from '../../types';
import { isGifImage } from '../gifMedia';
import { getClipDuration } from '../mediaPosition';
import { setCropSide } from './cropBox';
import { CROP_ASPECTS, DEGREE_RANGE, FRAME_CHOICES, PERCENT_RANGE, RESIZE_MODES } from './mediaTools';
import { clamp, fitCropRect, MAX_PIXEL_SIZE, resolveCropPixels, resolveResizePixels, type PixelRect, type PixelSize } from './toolGeometry';
import type { CropRect, MediaToolSettings, MediaToolSettingsOf } from './types';

export type ToolInput = PixelSize & { duration?: number };
type ToolUnit = 'px' | 'percent' | 'seconds' | 'degrees';
export type ToolOption = { value: string; labelKey?: MessageKey };

type ControlBase = { id: string; labelKey: MessageKey; value: string };
export type SelectToolControl = ControlBase & { kind: 'select'; options: readonly ToolOption[] };
export type NumberToolControl = ControlBase & { kind: 'number'; min: number; max?: number; step: number; unit: ToolUnit; isReadOnly?: true; emptyLabelKey?: MessageKey };
export type SwitchToolControl = ControlBase & { kind: 'switch' };
export type ToolControl = SelectToolControl | NumberToolControl | SwitchToolControl;

export type ToolSettingsChange =
  | { ok: true; settings: MediaToolSettings }
  | { ok: false; reason: 'unknown_control' | 'read_only' }
  | { ok: false; reason: 'invalid_value'; allowed?: string[]; min?: number; max?: number };

export type ToolNote = 'turned' | 'gif' | 'endCut' | 'pastEnd';

export const UNKNOWN_INPUT: PixelSize = { width: 1600, height: 900 };
export const MIN_TRIM_SECONDS = 0.1;

const ON = 'on';
const OFF = 'off';

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

const toSwitch = (isOn: boolean): string => (isOn ? ON : OFF);

export const getToolInput = (item: CanvasImage | undefined): ToolInput | undefined => {
  if (!item) return undefined;
  const { naturalWidth: width, naturalHeight: height } = item;
  return { width, height, duration: getClipDuration(item) };
};

const getKnownSize = (input: PixelSize | undefined): PixelSize | undefined => (input && input.width > 0 && input.height > 0 ? input : undefined);

export const getShownCropRect = ({ rect, aspect }: MediaToolSettingsOf<'crop'>, input: PixelSize | undefined): CropRect => (
  fitCropRect(rect, aspect, getKnownSize(input) ?? UNKNOWN_INPUT)
);

export const getCropInput = (item: CanvasImage | undefined): PixelSize => getKnownSize(getToolInput(item)) ?? UNKNOWN_INPUT;

export type CropPlace = PixelRect & { unit: 'px' | 'percent' };

export const describeCropPlace = (settings: MediaToolSettingsOf<'crop'>, input: PixelSize | undefined): CropPlace => {
  const size = getKnownSize(input);
  if (size) return { ...resolveCropPixels(settings, size), unit: 'px' };
  const { x, y, width, height } = getShownCropRect(settings, input);
  return { x: round(x * 100, 1), y: round(y * 100, 1), width: round(width * 100, 1), height: round(height * 100, 1), unit: 'percent' };
};

const listCropNumbers = (settings: MediaToolSettingsOf<'crop'>, input: PixelSize | undefined): NumberToolControl[] => {
  const size = getKnownSize(input);
  const { unit, ...shown } = describeCropPlace(settings, input);
  const whole = size ?? { width: 100, height: 100 };
  const common = { kind: 'number', step: 1, unit } as const;
  return [
    { ...common, id: 'x', labelKey: 'nodes.tool.x', value: String(shown.x), min: 0, max: round(whole.width - shown.width, 1) },
    { ...common, id: 'y', labelKey: 'nodes.tool.y', value: String(shown.y), min: 0, max: round(whole.height - shown.height, 1) },
    { ...common, id: 'width', labelKey: 'nodes.tool.width', value: String(shown.width), min: 1, max: whole.width },
    { ...common, id: 'height', labelKey: 'nodes.tool.height', value: String(shown.height), min: 1, max: whole.height },
  ];
};

const listResizeControls = (settings: MediaToolSettingsOf<'resize'>, input: PixelSize | undefined): ToolControl[] => {
  const { mode, percent, longestSide, width, height, keepRatio } = settings;
  const pixels = { kind: 'number', min: 1, max: MAX_PIXEL_SIZE, step: 1, unit: 'px' } as const;
  if (mode === 'percent') return [{ kind: 'number', id: 'percent', labelKey: 'nodes.tool.percent', value: String(percent), ...PERCENT_RANGE, step: 1, unit: 'percent' }];
  if (mode === 'longestSide') return [{ ...pixels, id: 'longestSide', labelKey: 'nodes.tool.longestSide', value: String(longestSide) }];
  const size = getKnownSize(input);
  const followingHeight = size ? String(resolveResizePixels(settings, size).height) : '';
  return [
    { ...pixels, id: 'width', labelKey: 'nodes.tool.width', value: String(width) },
    { ...pixels, id: 'height', labelKey: 'nodes.tool.height', value: keepRatio ? followingHeight : String(height), ...(keepRatio ? { isReadOnly: true, emptyLabelKey: 'nodes.tool.auto' } as const : {}) },
    { kind: 'switch', id: 'keepRatio', labelKey: 'nodes.tool.keepRatio', value: toSwitch(keepRatio) },
  ];
};

const listTrimControls = ({ start, end }: MediaToolSettingsOf<'trim'>, duration: number | undefined): ToolControl[] => {
  const latestStart = end ?? duration;
  const common = { kind: 'number', step: 0.1, unit: 'seconds' } as const;
  return [
    {
      ...common, id: 'start', labelKey: 'nodes.tool.start', value: String(round(start, 2)), min: 0,
      ...(latestStart === undefined ? {} : { max: round(Math.max(0, latestStart - MIN_TRIM_SECONDS), 2) }),
    },
    {
      ...common, id: 'end', labelKey: 'nodes.tool.end', value: end === null ? '' : String(round(end, 2)), min: round(start + MIN_TRIM_SECONDS, 2), emptyLabelKey: 'nodes.tool.toEnd',
      ...(duration === undefined ? {} : { max: round(Math.max(start + MIN_TRIM_SECONDS, duration), 2) }),
    },
  ];
};

const toOptions = <Choice extends string>(choices: readonly Choice[], labelKeys: Partial<Record<Choice, MessageKey>>): ToolOption[] => (
  choices.map(value => ({ value, ...(labelKeys[value] ? { labelKey: labelKeys[value] } : {}) }))
);

const ASPECT_OPTIONS = toOptions(CROP_ASPECTS, { free: 'nodes.tool.aspect.free', original: 'nodes.tool.aspect.original' });
const MODE_OPTIONS = toOptions(RESIZE_MODES, { percent: 'nodes.tool.percent', longestSide: 'nodes.tool.longestSide', exact: 'nodes.tool.mode.exact' });
const FRAME_OPTIONS = toOptions(FRAME_CHOICES, { first: 'nodes.tool.frame.first', last: 'nodes.tool.frame.last', time: 'nodes.tool.frame.time' });

export const listToolControls = (settings: MediaToolSettings, input?: ToolInput): ToolControl[] => {
  switch (settings.tool) {
    case 'crop': return [{ kind: 'select', id: 'aspect', labelKey: 'nodes.tool.aspect', value: settings.aspect, options: ASPECT_OPTIONS }, ...listCropNumbers(settings, input)];
    case 'resize': return [{ kind: 'select', id: 'mode', labelKey: 'nodes.tool.mode', value: settings.mode, options: MODE_OPTIONS }, ...listResizeControls(settings, input)];
    case 'rotate': return [
      { kind: 'number', id: 'degrees', labelKey: 'nodes.tool.angle', value: String(round(settings.degrees, 1)), ...DEGREE_RANGE, step: 1, unit: 'degrees' },
      { kind: 'switch', id: 'flipHorizontal', labelKey: 'nodes.tool.flipHorizontal', value: toSwitch(settings.flipHorizontal) },
      { kind: 'switch', id: 'flipVertical', labelKey: 'nodes.tool.flipVertical', value: toSwitch(settings.flipVertical) },
    ];
    case 'captureFrame': return [
      { kind: 'select', id: 'at', labelKey: 'nodes.tool.frame', value: settings.at, options: FRAME_OPTIONS },
      ...(settings.at === 'time' ? [{
        kind: 'number', id: 'seconds', labelKey: 'nodes.tool.seconds', value: String(round(settings.seconds, 2)), min: 0, step: 0.1, unit: 'seconds',
        ...(input?.duration === undefined ? {} : { max: round(input.duration, 2) }),
      } as const] : []),
    ];
    case 'trim': return listTrimControls(settings, input?.duration);
    case 'extractAudio': return [];
  }
};

const pickOption = <Choice extends string>(choices: readonly Choice[], value: string): Choice | undefined => choices.find(choice => choice === value);

const applyCropNumber = (settings: MediaToolSettingsOf<'crop'>, id: string, value: number, input: PixelSize | undefined): MediaToolSettings => {
  const size = getKnownSize(input);
  const shape = { aspect: settings.aspect, input: size ?? UNKNOWN_INPUT };
  const rect = getShownCropRect(settings, input);
  const isAcross = id === 'x' || id === 'width';
  const fraction = value / (size ? (isAcross ? size.width : size.height) : 100);
  if (id === 'x') return { ...settings, rect: { ...rect, x: Math.min(fraction, 1 - rect.width) } };
  if (id === 'y') return { ...settings, rect: { ...rect, y: Math.min(fraction, 1 - rect.height) } };
  return { ...settings, rect: setCropSide(rect, isAcross ? 'width' : 'height', fraction, shape) };
};

const applyNumber = (settings: MediaToolSettings, id: string, value: number, input: ToolInput | undefined): MediaToolSettings => {
  if (settings.tool === 'crop') return applyCropNumber(settings, id, value, input);
  return { ...settings, [id]: settings.tool === 'resize' && id !== 'percent' ? Math.round(value) : value };
};

const applySelect = (settings: MediaToolSettings, value: string, input: ToolInput | undefined): MediaToolSettings => {
  const aspect = pickOption(CROP_ASPECTS, value);
  const mode = pickOption(RESIZE_MODES, value);
  const at = pickOption(FRAME_CHOICES, value);
  if (settings.tool === 'crop' && aspect) {
    return { ...settings, aspect, rect: aspect === 'free' ? getShownCropRect(settings, input) : { x: 0, y: 0, width: 1, height: 1 } };
  }
  if (settings.tool === 'resize' && mode) return { ...settings, mode };
  return settings.tool === 'captureFrame' && at ? { ...settings, at } : settings;
};

const applySwitch = (settings: MediaToolSettings, id: string, isOn: boolean, input: ToolInput | undefined): MediaToolSettings => {
  if (settings.tool !== 'resize' || isOn) return { ...settings, [id]: isOn };
  const size = getKnownSize(input);
  return { ...settings, keepRatio: false, ...(size ? { height: Math.min(MAX_PIXEL_SIZE, resolveResizePixels(settings, size).height) } : {}) };
};

export const parseToolNumber = (text: string): number | undefined => {
  const cleaned = text.trim().replace(',', '.');
  const value = cleaned === '' ? NaN : Number(cleaned);
  return Number.isFinite(value) ? value : undefined;
};

export const applyToolControl = (settings: MediaToolSettings, id: string, value: string, input?: ToolInput): ToolSettingsChange => {
  const control = listToolControls(settings, input).find(candidate => candidate.id === id);
  if (!control) return { ok: false, reason: 'unknown_control' };
  if (control.kind === 'select') {
    const allowed = control.options.map(option => option.value);
    return allowed.includes(value) ? { ok: true, settings: applySelect(settings, value, input) } : { ok: false, reason: 'invalid_value', allowed };
  }
  if (control.kind === 'switch') {
    return value === ON || value === OFF ? { ok: true, settings: applySwitch(settings, id, value === ON, input) } : { ok: false, reason: 'invalid_value', allowed: [ON, OFF] };
  }
  if (control.isReadOnly) return { ok: false, reason: 'read_only' };
  if (settings.tool === 'trim' && id === 'end' && value.trim() === '') return { ok: true, settings: { ...settings, end: null } };
  const { min, max } = control;
  const number = parseToolNumber(value);
  if (number === undefined || number < min || (max !== undefined && number > max)) return { ok: false, reason: 'invalid_value', min, ...(max === undefined ? {} : { max }) };
  return { ok: true, settings: applyNumber(settings, id, number, input) };
};

export const turnBy = (settings: MediaToolSettingsOf<'rotate'>, degrees: number): MediaToolSettingsOf<'rotate'> => {
  const turned = ((settings.degrees + degrees) % 360 + 360) % 360;
  return { ...settings, degrees: turned > 180 ? turned - 360 : turned };
};

export type TrimSpan = Pick<MediaToolSettingsOf<'trim'>, 'start' | 'end'>;

export const getTimeStep = (duration: number): number => (duration > 3 ? 0.1 : 0.01);

export const moveTrimEdge = ({ start, end }: TrimSpan, edge: 'start' | 'end', seconds: number, duration: number): TrimSpan => {
  const shortest = Math.min(MIN_TRIM_SECONDS, duration);
  if (edge === 'start') return { start: round(clamp(seconds, 0, Math.max(0, Math.min(end ?? duration, duration) - shortest)), 2), end };
  const next = round(Math.max(seconds, Math.min(start, duration - shortest) + shortest), 2);
  return { start, end: next >= duration - 1e-6 ? null : next };
};

export const formatClipTime = (seconds: number): string => {
  const rounded = round(Math.max(0, seconds), 2);
  const minutes = Math.floor(rounded / 60);
  const [whole, fraction] = String(round(rounded - minutes * 60, 2)).split('.');
  return `${minutes}:${whole.padStart(2, '0')}${fraction ? `.${fraction}` : ''}`;
};

export const formatPixels = ({ width, height }: PixelSize): string => `${width} × ${height}`;

const describeCrop = (settings: MediaToolSettingsOf<'crop'>, t: Translate, input: PixelSize | undefined): string[] => {
  const { aspect } = settings;
  const size = getKnownSize(input);
  const name = aspect === 'original' ? t('nodes.tool.aspect.original') : aspect;
  const rect = getShownCropRect(settings, input);
  const isWhole = rect.width === 1 && rect.height === 1;
  const shownSize = size ? formatPixels(resolveCropPixels(settings, size)) : `${Math.round(rect.width * 100)}% × ${Math.round(rect.height * 100)}%`;
  return [...(aspect === 'free' ? [] : [name]), ...(size || (aspect === 'free' && !isWhole) ? [shownSize] : [])];
};

const describeTrim = ({ start, end }: MediaToolSettingsOf<'trim'>, t: Translate): string[] => {
  if (end !== null) return [t('nodes.tool.summary.range', { start: formatClipTime(start), end: formatClipTime(end) })];
  return start > 0 ? [t('nodes.tool.summary.toEnd', { start: formatClipTime(start) })] : [];
};

const describeResize = ({ mode, percent, longestSide, width, height, keepRatio }: MediaToolSettingsOf<'resize'>): string => {
  if (mode === 'percent') return `${percent}%`;
  if (mode === 'longestSide') return `${longestSide} px`;
  return keepRatio ? `${width} px` : formatPixels({ width, height });
};

export const describeToolSettings = (settings: MediaToolSettings, t: Translate, input?: PixelSize): string[] => {
  switch (settings.tool) {
    case 'crop': return describeCrop(settings, t, input);
    case 'resize': return [describeResize(settings)];
    case 'rotate': return [`${round(settings.degrees, 1)}°`, ...(settings.flipHorizontal || settings.flipVertical ? [t('nodes.tool.summary.flipped')] : [])];
    case 'captureFrame': return [settings.at === 'time' ? t('nodes.tool.summary.at', { time: formatClipTime(settings.seconds) }) : t(`nodes.tool.frame.${settings.at}`)];
    case 'trim': return describeTrim(settings, t);
    case 'extractAudio': return [];
  }
};

export const isTurnedItem = ({ mediaType, rotation }: Pick<CanvasImage, 'mediaType' | 'rotation'>): boolean => (
  mediaType !== 'audio' && Math.abs(rotation % (Math.PI * 2)) > 1e-3
);

export const listToolNotes = (settings: MediaToolSettings, item: CanvasImage | undefined): ToolNote[] => {
  if (!item) return [];
  const duration = getClipDuration(item);
  return [
    ...(isTurnedItem(item) && settings.tool !== 'trim' && settings.tool !== 'extractAudio' ? ['turned' as const] : []),
    ...(isGifImage(item) ? ['gif' as const] : []),
    ...(settings.tool === 'trim' && duration !== undefined && settings.end !== null && settings.end > duration + 0.01 && settings.start < duration ? ['endCut' as const] : []),
    ...(settings.tool === 'captureFrame' && settings.at === 'time' && duration !== undefined && settings.seconds > duration + 0.01 ? ['pastEnd' as const] : []),
  ];
};
