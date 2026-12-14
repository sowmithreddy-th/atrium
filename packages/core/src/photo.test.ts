import { describe, expect, it } from 'vitest';
import { ClonaarMemoryError } from './errors.js';
import { cleanPhoto, PHOTO_MAX_BYTES } from './photo.js';

/** A segment: marker, then a two-byte length that counts itself, then the body. */
function segment(marker: number, body: number[]): number[] {
  const length = body.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...body];
}

const text = (value: string) => [...new TextEncoder().encode(value)];

/** The shape of a phone's JPEG: JFIF, EXIF with a location, a comment, the frame, the picture. */
function jpeg(options: { width?: number; height?: number; exif?: boolean } = {}) {
  const { width = 256, height = 256, exif = true } = options;
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xe0, text('JFIF\0')),
    ...(exif ? segment(0xe1, text('Exif\0\0GPS 51.5007N 0.1246W')) : []),
    ...(exif ? segment(0xfe, text('taken at home')) : []),
    ...segment(0xdb, Array(65).fill(1)),
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x12,
    0x34,
    0xff,
    0x00,
    0x56,
    0xff,
    0xd9,
  ]);
}

const has = (bytes: Uint8Array, value: string) =>
  Buffer.from(bytes).includes(Buffer.from(value, 'utf8'));

describe('cleanPhoto', () => {
  it('removes where a photo was taken, and comments, and keeps the picture', () => {
    const before = jpeg();
    expect(has(before, 'GPS')).toBe(true);
    const { data, version } = cleanPhoto(before);
    expect(has(data, 'GPS')).toBe(false);
    expect(has(data, 'taken at home')).toBe(false);
    expect(has(data, 'JFIF')).toBe(true);
    expect([...data.slice(-6)]).toEqual([0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]);
    expect(version).toMatch(/^[0-9a-f]{16}$/);
  });

  it('gives the same picture the same version, whatever it carried', () => {
    expect(cleanPhoto(jpeg()).version).toBe(cleanPhoto(jpeg({ exif: false })).version);
  });

  it.each([
    ['a PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['text', new TextEncoder().encode('<svg onload=alert(1)>')],
    ['a cut-off JPEG', jpeg().slice(0, 30)],
    ['a picture too large', jpeg({ width: 4000, height: 3000 })],
    ['a file too large', new Uint8Array(PHOTO_MAX_BYTES + 1).fill(0xff)],
  ])('refuses %s with a sentence', (_, bytes) => {
    expect(() => cleanPhoto(bytes)).toThrow(ClonaarMemoryError);
  });
});
