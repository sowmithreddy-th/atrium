import { createHash } from 'node:crypto';
import { ClonaarMemoryError } from './errors.js';

/** A member's photo: a small JPEG, and a short name for this version of it (for caching). */
export interface Photo {
  readonly data: Uint8Array;
  readonly version: string;
}

/** The page shrinks a photo to 256 × 256 before sending it, which comes to about 15–40 KB. */
export const PHOTO_MAX_BYTES = 200 * 1024;
export const PHOTO_MAX_SIDE = 1024;

const TOO_BIG = `Choose a smaller photo: at most ${PHOTO_MAX_BYTES / 1024} KB and ${PHOTO_MAX_SIDE} pixels on each side. Your page shrinks photos itself when its script runs.`;
const NOT_JPEG =
  'Choose a JPEG photo (.jpg). Your page turns other photos into one itself when its script runs.';

/**
 * Checks a photo and returns it with everything but the picture removed: a camera's details,
 * where it was taken (EXIF and XMP, in APP1), comments and any other application data. Only JPEG
 * is taken, and only one small enough to be a profile photo.
 */
export function cleanPhoto(bytes: Uint8Array): Photo {
  if (bytes.length > PHOTO_MAX_BYTES) {
    throw new ClonaarMemoryError('invalid', TOO_BIG);
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new ClonaarMemoryError('invalid', NOT_JPEG);
  }
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  let size: { width: number; height: number } | undefined;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) {
      throw new ClonaarMemoryError('invalid', NOT_JPEG);
    }
    const marker = bytes[at + 1] ?? 0;
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Markers without a length.
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (marker === 0xd9) {
      break;
    }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (length < 2 || at + 2 + length > bytes.length) {
      throw new ClonaarMemoryError('invalid', NOT_JPEG);
    }
    const segment = bytes.subarray(at, at + 2 + length);
    // Start of frame (SOF0–SOF15, except DHT, JPG and DAC): the picture's size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      size = {
        height: ((segment[5] ?? 0) << 8) | (segment[6] ?? 0),
        width: ((segment[7] ?? 0) << 8) | (segment[8] ?? 0),
      };
    }
    // APP1–APP15 (EXIF, XMP, ICC, maker notes…) and comments are dropped; APP0 (JFIF) stays.
    const dropped = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!dropped) {
      kept.push(segment);
    }
    at += 2 + length;
    if (marker === 0xda) {
      // The image data runs to the end; only the end-of-image marker follows it.
      let end = bytes.length;
      while (end > at && !(bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9)) {
        end -= 1;
      }
      if (end <= at) {
        throw new ClonaarMemoryError('invalid', NOT_JPEG);
      }
      kept.push(bytes.subarray(at, end));
      at = end;
      break;
    }
  }
  if (!size || size.width === 0 || size.height === 0) {
    throw new ClonaarMemoryError('invalid', NOT_JPEG);
  }
  if (size.width > PHOTO_MAX_SIDE || size.height > PHOTO_MAX_SIDE) {
    throw new ClonaarMemoryError('invalid', TOO_BIG);
  }
  const length = kept.reduce((total, part) => total + part.length, 0);
  const data = new Uint8Array(length);
  let offset = 0;
  for (const part of kept) {
    data.set(part, offset);
    offset += part.length;
  }
  const version = createHash('sha256').update(data).digest('hex').slice(0, 16);
  return { data, version };
}
