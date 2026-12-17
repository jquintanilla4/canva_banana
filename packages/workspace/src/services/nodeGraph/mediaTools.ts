import type { CanvasMediaType } from '../../types';
import { isRecord } from '../../utils/isRecord';
import { MAX_PIXEL_SIZE, MIN_CROP_FRACTION } from './toolGeometry';
import type { CropAspect, CropRect, FrameChoice, MediaToolKind, MediaToolSettings, MediaToolSettingsOf, ResizeMode } from './types';

type DefaultSettings = { readonly [Tool in MediaToolKind]: MediaToolSettingsOf<Tool> };

const WHOLE_IMAGE: CropRect = { x: 0, y: 0, width: 1, height: 1 };

const DEFAULT_SETTINGS: DefaultSettings = {
  crop: { tool: 'crop', rect: WHOLE_IMAGE, aspect: 'free' },
  resize: { tool: 'resize', mode: 'percent', width: 1024, height: 1024, keepRatio: true, percent: 50, longestSide: 1024 },
  rotate: { tool: 'rotate', degrees: 90, flipHorizontal: false, flipVertical: false },
  captureFrame: { tool: 'captureFrame', at: 'first', seconds: 0 },
  trim: { tool: 'trim', start: 0, end: null },
  extractAudio: { tool: 'extractAudio' },
};

const OUTPUT_TYPES: Record<MediaToolKind, CanvasMediaType | undefined> = {
  crop: 'image', resize: 'image', rotate: 'image', captureFrame: 'image', trim: undefined, extractAudio: 'audio',
};

export const MEDIA_TOOLS: readonly MediaToolKind[] = ['crop', 'resize', 'rotate', 'captureFrame', 'trim', 'extractAudio'];
export const CROP_ASPECTS: readonly CropAspect[] = ['free', 'original', '1:1', '4:3', '3:4', '3:2', '2:3', '16:9', '9:16'];
export const RESIZE_MODES: readonly ResizeMode[] = ['percent', 'longestSide', 'exact'];
export const FRAME_CHOICES: readonly FrameChoice[] = ['first', 'last', 'time'];
export const PERCENT_RANGE = { min: 1, max: 400 } as const;
export const DEGREE_RANGE = { min: -180, max: 180 } as const;

export const createToolSettings = <Tool extends MediaToolKind>(tool: Tool): MediaToolSettingsOf<Tool> => DEFAULT_SETTINGS[tool];

export const getFixedOutputType = (tool: MediaToolKind): CanvasMediaType | undefined => OUTPUT_TYPES[tool];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const readNumber = (value: unknown, fallback: number, { min, max }: { min: number; max: number }): number => (
  isFiniteNumber(value) ? Math.min(max, Math.max(min, value)) : fallback
);

const readSide = (value: unknown, fallback: number): number => Math.round(readNumber(value, fallback, { min: 1, max: MAX_PIXEL_SIZE }));

const readSeconds = (value: unknown): number => readNumber(value, 0, { min: 0, max: Number.MAX_SAFE_INTEGER });

const readChoice = <Choice extends string>(choices: readonly Choice[], value: unknown, fallback: Choice): Choice => (
  choices.find(choice => choice === value) ?? fallback
);

const readSwitch = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

const EDGE_TOLERANCE = 1e-9;

const readSpan = (offset: unknown, length: unknown): [number, number] => {
  const start = readNumber(offset, 0, { min: 0, max: 1 - MIN_CROP_FRACTION });
  const size = readNumber(length, 1, { min: MIN_CROP_FRACTION, max: 1 });
  return [start, start + size > 1 + EDGE_TOLERANCE ? 1 - start : size];
};

const readRect = (value: unknown): CropRect => {
  if (!isRecord(value)) return WHOLE_IMAGE;
  const [x, width] = readSpan(value.x, value.width);
  const [y, height] = readSpan(value.y, value.height);
  return { x, y, width, height };
};

export const normalizeToolSettings = (value: unknown): MediaToolSettings | undefined => {
  if (!isRecord(value)) return undefined;
  switch (value.tool) {
    case 'crop': return { tool: 'crop', rect: readRect(value.rect), aspect: readChoice(CROP_ASPECTS, value.aspect, DEFAULT_SETTINGS.crop.aspect) };
    case 'resize': {
      const { mode, width, height, keepRatio, percent, longestSide } = DEFAULT_SETTINGS.resize;
      return {
        tool: 'resize',
        mode: readChoice(RESIZE_MODES, value.mode, mode),
        width: readSide(value.width, width),
        height: readSide(value.height, height),
        keepRatio: readSwitch(value.keepRatio, keepRatio),
        percent: readNumber(value.percent, percent, PERCENT_RANGE),
        longestSide: readSide(value.longestSide, longestSide),
      };
    }
    case 'rotate': return {
      tool: 'rotate',
      degrees: readNumber(value.degrees, DEFAULT_SETTINGS.rotate.degrees, DEGREE_RANGE),
      flipHorizontal: readSwitch(value.flipHorizontal, false),
      flipVertical: readSwitch(value.flipVertical, false),
    };
    case 'captureFrame': return {
      tool: 'captureFrame', at: readChoice(FRAME_CHOICES, value.at, DEFAULT_SETTINGS.captureFrame.at), seconds: readSeconds(value.seconds),
    };
    case 'trim': {
      const start = readSeconds(value.start);
      return { tool: 'trim', start, end: isFiniteNumber(value.end) && value.end > start ? value.end : null };
    }
    case 'extractAudio': return { tool: 'extractAudio' };
    default: return undefined;
  }
};
