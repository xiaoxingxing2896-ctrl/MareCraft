import { describe, expect, it } from 'vitest';
import { inspectImage, sha256Hex } from '../../src/lib/image';
import { MAX_PHOTO_BYTES } from '../../src/lib/post-validation';
import { makeGif, makeJpegHeader, makePng, makeWebp } from '../helpers/images';

describe('image content inspection', () => {
  it('reads real PNG dimensions and rejects corrupt or truncated PNG data', () => {
    const png = makePng(7, 5);
    expect(inspectImage(png)).toMatchObject({ contentType: 'image/png', extension: 'png', width: 7, height: 5 });
    const corrupt = Buffer.from(png);
    corrupt[20] ^= 0xff;
    expect(inspectImage(corrupt)).toBeNull();
    expect(inspectImage(png.subarray(0, 30))).toBeNull();
    expect(inspectImage(Buffer.from('not an image'))).toBeNull();
    expect(inspectImage(Buffer.alloc(0))).toBeNull();
    expect(inspectImage(makePng(0, 3))).toBeNull();
    expect(inspectImage(makeWebp(0, 2))).toBeNull();
    expect(inspectImage(Buffer.alloc(MAX_PHOTO_BYTES + 1))).toBeNull();
  });

  it('reads JPEG SOF dimensions and requires SOI/EOI markers', () => {
    const jpeg = makeJpegHeader(13, 9);
    expect(inspectImage(jpeg)).toMatchObject({ contentType: 'image/jpeg', extension: 'jpg', width: 13, height: 9 });
    const noEnd = jpeg.subarray(0, jpeg.length - 2);
    expect(inspectImage(noEnd)).toBeNull();
    expect(inspectImage(makeJpegHeader(0, 2))).toBeNull();
  });

  it('reads WebP RIFF/VP8 dimensions and rejects wrong RIFF sizes or signatures', () => {
    const webp = makeWebp(11, 6);
    expect(inspectImage(webp)).toMatchObject({ contentType: 'image/webp', extension: 'webp', width: 11, height: 6 });
    const wrongSize = Buffer.from(webp);
    wrongSize.writeUInt32LE(21, 4);
    expect(inspectImage(wrongSize)).toBeNull();
    const wrongCode = Buffer.from(webp);
    wrongCode[23] = 0;
    expect(inspectImage(wrongCode)).toBeNull();
  });

  it('hashes bytes deterministically with SHA-256', async () => {
    const bytes = new TextEncoder().encode('MareCraft');
    const first = await sha256Hex(bytes);
    const second = await sha256Hex(bytes);
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).not.toContain('MareCraft');
  });

  it('reads GIF dimensions and rejects invalid GIF signatures or zero dimensions', () => {
    expect(inspectImage(makeGif(16, 9))).toMatchObject({ contentType: 'image/gif', extension: 'gif', width: 16, height: 9 });
    expect(inspectImage(makeGif(0, 9))).toBeNull();
    const bad = makeGif(4, 4);
    bad.write('GIF00a', 0, 'ascii');
    expect(inspectImage(bad)).toBeNull();
    expect(inspectImage(makeGif(4, 4).subarray(0, 13))).toBeNull();
  });
});
