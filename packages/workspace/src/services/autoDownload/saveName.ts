import type { CanvasImage } from '../../types';
import { getDownloadName, sanitizeCanvasMediaFileName } from '../canvasMediaDownloadService';

const KNOWN_EXTENSIONS = new Set([
  'aac', 'aif', 'aiff', 'avif', 'bmp', 'flac', 'gif', 'heic', 'heif', 'jpeg', 'jpg', 'm4a', 'm4v', 'mkv', 'mov', 'mp3', 'mp4',
  'oga', 'ogg', 'opus', 'png', 'svg', 'tif', 'tiff', 'wav', 'webm', 'webp', 'wmv', 'avi',
]);

const EXTENSIONS_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
  'video/quicktime': 'mov', 'video/x-matroska': 'mkv',
};

const DEFAULT_EXTENSIONS: Record<CanvasImage['mediaType'], string> = { image: 'png', video: 'mp4', audio: 'webm' };

const getExtension = ({ file, mediaType }: CanvasImage): string => {
  const type = (file?.type ?? '').split(';')[0].trim().toLowerCase();
  const subtype = type.split('/')[1] ?? '';
  return EXTENSIONS_BY_TYPE[type] ?? (KNOWN_EXTENSIONS.has(subtype) ? subtype : DEFAULT_EXTENSIONS[mediaType]);
};

export const getSaveName = (item: CanvasImage): string => {
  const extension = getExtension(item);
  const name = getDownloadName(item).replace(/^[\s.]+/, '');
  const hasExtension = KNOWN_EXTENSIONS.has(/\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? '');
  return sanitizeCanvasMediaFileName(hasExtension ? name : `${name || item.mediaType}.${extension}`, `${item.mediaType}.${extension}`);
};
