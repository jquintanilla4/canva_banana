import { ensureRealSnapshotFile } from '../snapshotService';
import { getImageElementSourceFile, registerImageElementSourceFile } from '../imageSourceRegistry';

export { getImageElementSourceFile, registerImageElementSourceFile };

const DIRECT_UPLOAD_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const JPEG_SOI_MARKER = 0xffd8;
const JPEG_APP1_MARKER = 0xffe1;
const JPEG_SOS_MARKER = 0xffda;
const JPEG_EOI_MARKER = 0xffd9;
const EXIF_ORIENTATION_TAG = 0x0112;
const MAX_CONTAINER_SEGMENTS = 128;
const MAX_PNG_CHUNKS = 65_536;
const MAX_EXIF_SEGMENT_BYTES = 256 * 1024;

export type ImageUploadResolution =
  | { kind: 'direct'; file: File }
  | { kind: 'rasterize'; preferredMimeType?: 'image/jpeg'; quality?: number };

export type JpegExifInspection =
  | { kind: 'upright' }
  | { kind: 'rotated'; orientation: number }
  | { kind: 'indeterminate' };

export const normalizeImageMimeType = (mimeType: string | undefined): string =>
  (mimeType ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';

export const isFalDirectUploadImageMimeType = (mimeType: string | undefined): boolean =>
  DIRECT_UPLOAD_IMAGE_MIME_TYPES.has(normalizeImageMimeType(mimeType));

const readSliceBuffer = async (blob: Blob, start: number, end: number): Promise<ArrayBuffer | null> => {
  if (start >= blob.size || end <= start) return null;
  const slice = blob.slice(start, Math.min(end, blob.size));
  if (typeof slice.arrayBuffer !== 'function') return null;
  return slice.arrayBuffer();
};

const parseExifOrientationPayload = (view: DataView): number | null => {
  const length = view.byteLength;
  if (length < 14) return null;
  const isExifHeader = view.getUint32(0, false) === 0x45786966 && view.getUint16(4, false) === 0x0000;
  if (!isExifHeader) return null;
  const tiffStart = 6;
  const byteOrder = view.getUint16(tiffStart, false);
  const littleEndian = byteOrder === 0x4949;
  if (!littleEndian && byteOrder !== 0x4d4d) return null;
  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return null;
  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifdStart = tiffStart + firstIfdOffset;
  if (ifdStart + 2 > length) return null;
  const entryCount = view.getUint16(ifdStart, littleEndian);
  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = ifdStart + 2 + index * 12;
    if (entryOffset + 12 > length) return null;
    if (view.getUint16(entryOffset, littleEndian) === EXIF_ORIENTATION_TAG) {
      const orientation = view.getUint16(entryOffset + 8, littleEndian);
      return orientation >= 1 && orientation <= 8 ? orientation : null;
    }
  }
  return 1;
};

export const inspectJpegExifOrientation = async (blob: Blob): Promise<JpegExifInspection> => {
  try {
    const soiBuffer = await readSliceBuffer(blob, 0, 2);
    if (!soiBuffer || soiBuffer.byteLength < 2) {
      return { kind: 'indeterminate' };
    }
    const soiView = new DataView(soiBuffer);
    if (soiView.getUint16(0, false) !== JPEG_SOI_MARKER) {
      return { kind: 'indeterminate' };
    }

    let offset = 2;
    for (let segment = 0; segment < MAX_CONTAINER_SEGMENTS && offset < blob.size; segment += 1) {
      const prefixBuffer = await readSliceBuffer(blob, offset, offset + 16);
      if (!prefixBuffer || prefixBuffer.byteLength < 2) {
        return { kind: 'indeterminate' };
      }
      const prefix = new DataView(prefixBuffer);
      let cursor = 0;
      if (prefix.getUint8(cursor) !== 0xff) {
        return { kind: 'indeterminate' };
      }
      while (cursor < prefix.byteLength && prefix.getUint8(cursor) === 0xff) {
        cursor += 1;
      }
      if (cursor >= prefix.byteLength) {
        offset += cursor - 1;
        continue;
      }
      const marker = 0xff00 | prefix.getUint8(cursor);
      cursor += 1;
      offset += cursor;

      if (marker === JPEG_SOS_MARKER || marker === JPEG_EOI_MARKER) {
        return { kind: 'upright' };
      }
      if (marker >= 0xffd0 && marker <= 0xffd7) {
        continue;
      }

      const lengthBuffer = await readSliceBuffer(blob, offset, offset + 2);
      if (!lengthBuffer || lengthBuffer.byteLength < 2) {
        return { kind: 'indeterminate' };
      }
      const segmentLength = new DataView(lengthBuffer).getUint16(0, false);
      if (segmentLength < 2 || offset + segmentLength > blob.size) {
        return { kind: 'indeterminate' };
      }

      if (marker === JPEG_APP1_MARKER && segmentLength >= 16) {
        if (segmentLength > MAX_EXIF_SEGMENT_BYTES) {
          return { kind: 'indeterminate' };
        }
        const payloadBuffer = await readSliceBuffer(blob, offset + 2, offset + segmentLength);
        if (!payloadBuffer) {
          return { kind: 'indeterminate' };
        }
        const orientation = parseExifOrientationPayload(new DataView(payloadBuffer));
        if (orientation !== null) {
          return orientation === 1 ? { kind: 'upright' } : { kind: 'rotated', orientation };
        }
      }

      offset += segmentLength;
    }

    return { kind: 'indeterminate' };
  } catch {
    return { kind: 'indeterminate' };
  }
};

export const readJpegExifOrientation = async (blob: Blob): Promise<number | null> => {
  const inspection = await inspectJpegExifOrientation(blob);
  if (inspection.kind === 'rotated') return inspection.orientation;
  if (inspection.kind === 'upright') return 1;
  return null;
};

const isStaticUprightPng = async (blob: Blob): Promise<boolean> => {
  try {
    const header = await readSliceBuffer(blob, 0, 8);
    if (!header || header.byteLength < 8) return false;
    const sig = new Uint8Array(header);
    const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < 8; i += 1) {
      if (sig[i] !== expected[i]) return false;
    }
    let offset = 8;
    let sawIdat = false;
    for (let index = 0; index < MAX_PNG_CHUNKS && offset + 12 <= blob.size; index += 1) {
      const chunkHead = await readSliceBuffer(blob, offset, offset + 8);
      if (!chunkHead || chunkHead.byteLength < 8) return false;
      const view = new DataView(chunkHead);
      const length = view.getUint32(0, false);
      const nextOffset = offset + 12 + length;
      if (nextOffset > blob.size) return false;
      const type = String.fromCharCode(
        view.getUint8(4),
        view.getUint8(5),
        view.getUint8(6),
        view.getUint8(7),
      );
      if (type === 'acTL' || type === 'eXIf') {
        return false;
      }
      if (type === 'IDAT') {
        sawIdat = true;
      }
      if (type === 'IEND') {
        return sawIdat;
      }
      offset = nextOffset;
    }
    return false;
  } catch {
    return false;
  }
};

const isStaticUprightWebp = async (blob: Blob): Promise<boolean> => {
  try {
    const header = await readSliceBuffer(blob, 0, 30);
    if (!header || header.byteLength < 16) return false;
    const bytes = new Uint8Array(header);
    const ascii = (start: number, len: number) => String.fromCharCode(...bytes.subarray(start, start + len));
    if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') return false;
    const chunkType = ascii(12, 4);
    if (chunkType === 'VP8 ' || chunkType === 'VP8L') return true;
    if (chunkType === 'VP8X' && bytes.byteLength >= 21) {
      const flags = bytes[20];
      const hasAnimation = (flags & 0x02) !== 0;
      const hasExif = (flags & 0x08) !== 0;
      return !hasAnimation && !hasExif;
    }
    return false;
  } catch {
    return false;
  }
};

export const resolveDirectImageUploadFile = async (
  image: HTMLImageElement,
  maxBytes?: number,
): Promise<ImageUploadResolution> => {
  const sourceFile = getImageElementSourceFile(image);
  if (!sourceFile) {
    return { kind: 'rasterize' };
  }
  const mimeType = normalizeImageMimeType(sourceFile.type);
  if (!isFalDirectUploadImageMimeType(mimeType)) {
    return { kind: 'rasterize' };
  }
  const realFile = await ensureRealSnapshotFile(sourceFile);
  if (maxBytes !== undefined && realFile.size > maxBytes) {
    return { kind: 'rasterize' };
  }
  if (mimeType === 'image/jpeg') {
    const inspection = await inspectJpegExifOrientation(realFile);
    if (inspection.kind === 'rotated') {
      return { kind: 'rasterize', preferredMimeType: 'image/jpeg', quality: 0.95 };
    }
    if (inspection.kind === 'indeterminate') {
      return { kind: 'rasterize' };
    }
    return { kind: 'direct', file: realFile };
  }
  if (mimeType === 'image/png') {
    return (await isStaticUprightPng(realFile)) ? { kind: 'direct', file: realFile } : { kind: 'rasterize' };
  }
  if (mimeType === 'image/webp') {
    return (await isStaticUprightWebp(realFile)) ? { kind: 'direct', file: realFile } : { kind: 'rasterize' };
  }
  return { kind: 'rasterize' };
};
