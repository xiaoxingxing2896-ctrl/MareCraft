import { MAX_PHOTO_BYTES } from './post-validation';

export type ImageContentType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export interface ImageInfo {
  contentType: ImageContentType;
  extension: 'png' | 'jpg' | 'webp' | 'gif';
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] * 0x1000000) +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  );
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] +
    bytes[offset + 1] * 0x100 +
    bytes[offset + 2] * 0x10000 +
    bytes[offset + 3] * 0x1000000
  );
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let value = '';
  for (let index = 0; index < length; index += 1) value += String.fromCharCode(bytes[offset + index]);
  return value;
}

function inspectPng(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 33) return null;
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let hasHeader = false;
  let hasData = false;
  let hasEnd = false;
  while (offset + 12 <= bytes.length) {
    const length = u32be(bytes, offset);
    if (length > bytes.length - offset - 12) return null;
    const type = ascii(bytes, offset + 4, 4);
    const dataEnd = offset + 8 + length;
    const expectedCrc = u32be(bytes, dataEnd);
    if (crc32(bytes.subarray(offset + 4, dataEnd)) !== expectedCrc) return null;

    if (!hasHeader) {
      if (type !== 'IHDR' || length !== 13) return null;
      width = u32be(bytes, offset + 8);
      height = u32be(bytes, offset + 12);
      const bitDepth = bytes[offset + 16];
      const colorType = bytes[offset + 17];
      if (
        width < 1 ||
        height < 1 ||
        ![1, 2, 4, 8, 16].includes(bitDepth) ||
        ![0, 2, 3, 4, 6].includes(colorType)
      ) {
        return null;
      }
      hasHeader = true;
    } else if (type === 'IDAT') {
      hasData = true;
    } else if (type === 'IEND') {
      if (length !== 0) return null;
      hasEnd = true;
      break;
    }
    offset = dataEnd + 4;
  }

  if (!hasHeader || !hasData || !hasEnd) return null;
  return { contentType: 'image/png', extension: 'png', width, height };
}

function isJpegSof(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function inspectJpeg(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return null;

  let offset = 2;
  let width = 0;
  let height = 0;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9) break;
    if (marker === 0xda) break; // Start of scan; dimensions must have been found already.
    if (marker >= 0xd0 && marker <= 0xd7) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = u16be(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (isJpegSof(marker)) {
      if (segmentLength < 7) return null;
      height = u16be(bytes, offset + 3);
      width = u16be(bytes, offset + 5);
    }
    offset += segmentLength;
  }

  if (width < 1 || height < 1) return null;
  return { contentType: 'image/jpeg', extension: 'jpg', width, height };
}

function inspectWebp(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 30) return null;
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  if (u32le(bytes, 4) + 8 !== bytes.length) return null;

  const fourcc = ascii(bytes, 12, 4);
  const chunkSize = u32le(bytes, 16);
  const data = 20;
  if (chunkSize < 1 || data + chunkSize > bytes.length) return null;
  if (fourcc === 'VP8 ') {
    if (chunkSize < 10) return null;
    if (bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) return null;
    const width = u16le(bytes, data + 6) & 0x3fff;
    const height = u16le(bytes, data + 8) & 0x3fff;
    if (width < 1 || height < 1) return null;
    return { contentType: 'image/webp', extension: 'webp', width, height };
  }
  if (fourcc === 'VP8L') {
    if (chunkSize < 5 || bytes[data] !== 0x2f) return null;
    const bits = u32le(bytes, data + 1);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { contentType: 'image/webp', extension: 'webp', width, height };
  }
  if (fourcc === 'VP8X') {
    if (chunkSize < 10) return null;
    const width = u24le(bytes, data + 4) + 1;
    const height = u24le(bytes, data + 7) + 1;
    return { contentType: 'image/webp', extension: 'webp', width, height };
  }
  return null;
}

function inspectGif(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 13) return null;
  const signature = ascii(bytes, 0, 6);
  if (signature !== 'GIF87a' && signature !== 'GIF89a') return null;
  const width = u16le(bytes, 6);
  const height = u16le(bytes, 8);
  if (width < 1 || height < 1 || bytes[bytes.length - 1] !== 0x3b) return null;
  return { contentType: 'image/gif', extension: 'gif', width, height };
}

export function inspectImage(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
  return inspectPng(bytes) ?? inspectJpeg(bytes) ?? inspectWebp(bytes) ?? inspectGif(bytes);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
