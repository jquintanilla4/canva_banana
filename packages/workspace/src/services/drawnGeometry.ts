import type { CanvasImage } from '../types';
import { isGifFile } from './gifMedia';
import { isSvgFile } from './svgMedia';

type DrawnItem = Pick<CanvasImage, 'mediaType' | 'width' | 'height'> & { file?: File; rotation?: number };
export type DrawnGeometry = { angle: number; width: number; height: number };

const FULL_TURN = Math.PI * 2;
const ANGLE_STEPS = 1000;

const readAngle = (rotation = 0): number => {
  const turned = ((rotation % FULL_TURN) + FULL_TURN) % FULL_TURN;
  return Math.round(turned * ANGLE_STEPS) % Math.round(FULL_TURN * ANGLE_STEPS);
};

export const getDrawnGeometry = ({ mediaType, file, rotation, width, height }: DrawnItem): DrawnGeometry | null => {
  const angle = readAngle(rotation);
  const isDrawnAgain = mediaType === 'image' && (angle !== 0 || (file !== undefined && (isSvgFile(file) || isGifFile(file))));
  return isDrawnAgain ? { angle, width, height } : null;
};

export const hasSameDrawnGeometry = (one: DrawnItem, other: DrawnItem): boolean => {
  const first = getDrawnGeometry(one);
  const second = getDrawnGeometry(other);
  return first?.angle === second?.angle && first?.width === second?.width && first?.height === second?.height;
};
