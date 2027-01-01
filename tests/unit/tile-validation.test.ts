import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_TILE_BYTES,
  parseTileFilename,
  validateTileUpload,
} from '../../src/lib/tile-validation';

function fixture(name: string): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

describe('tile filename and upload validation', () => {
  it('parses positive and negative coordinates and rejects unsafe or malformed names', () => {
    expect(parseTileFilename('x0_z0.png')).toEqual({ filename: 'x0_z0.png', x: 0, z: 0 });
    expect(parseTileFilename('x459_z-17.PNG')).toEqual({
      filename: 'x459_z-17.PNG',
      x: 459,
      z: -17,
    });
    expect(parseTileFilename('C:\\fakepath\\x-1_z2.png')).toMatchObject({ x: -1, z: 2 });
    expect(parseTileFilename('tile.png')).toBeNull();
    expect(parseTileFilename('x1.5_z2.png')).toBeNull();
    expect(parseTileFilename('x1_z2.jpg')).toBeNull();
    expect(parseTileFilename('x999999999_z0.png')).toBeNull();
  });

  it('accepts a real 1024 PNG with a valid filename', () => {
    const result = validateTileUpload('x10_z-20.png', fixture('tile-1024.png'));
    expect(result).toMatchObject({
      ok: true,
      filename: 'x10_z-20.png',
      x: 10,
      z: -20,
      width: 1024,
      height: 1024,
    });
  });

  it('rejects empty, oversized, wrong-format, wrong-size and corrupt files', () => {
    expect(validateTileUpload('x0_z0.png', new Uint8Array())).toMatchObject({ ok: false, code: 'empty' });
    expect(validateTileUpload('x0_z0.png', new Uint8Array(MAX_TILE_BYTES + 1))).toMatchObject({
      ok: false,
      code: 'size',
    });
    expect(validateTileUpload('x0_z0.png', fixture('sample.jpg'))).toMatchObject({ ok: false, code: 'type' });
    expect(
      validateTileUpload('x0_z0.png', Buffer.from('this is not a png at all'),),
    ).toMatchObject({ ok: false, code: 'type' });
    expect(validateTileUpload('x0_z0.png', fixture('tile-512.png'))).toMatchObject({
      ok: false,
      code: 'dimensions',
    });
    const corrupt = Buffer.from(fixture('tile-1024.png'));
    corrupt[corrupt.length - 12] ^= 0xff;
    expect(validateTileUpload('x0_z0.png', corrupt)).toMatchObject({ ok: false, code: 'type' });
  });
});
