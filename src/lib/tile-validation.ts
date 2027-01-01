import { inspectImage } from './image';

export const TILE_DIMENSION = 1024;
export const MAX_TILE_BYTES = 8 * 1024 * 1024;
export const MAX_TILE_COORDINATE = 30_000_000;

export type TileLayer = 'base' | 'overlay';

export interface ParsedTileFilename {
  filename: string;
  x: number;
  z: number;
}

export type TileUploadResult =
  | {
      ok: true;
      filename: string;
      x: number;
      z: number;
      width: 1024;
      height: 1024;
      byteSize: number;
    }
  | {
      ok: false;
      code: 'empty' | 'size' | 'filename' | 'coordinates' | 'type' | 'dimensions';
      message: string;
    };

export function cleanTileFilename(value: string): string {
  return (
    value
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .split(/[\\/]/)
      .pop() ?? ''
  ).trim();
}

export function parseTileFilename(value: string): ParsedTileFilename | null {
  const filename = cleanTileFilename(value);
  if (!filename || filename.length > 200) return null;
  const match = /^x(-?\d+)_z(-?\d+)\.png$/i.exec(filename);
  if (!match) return null;
  const x = Number(match[1]);
  const z = Number(match[2]);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)) return null;
  if (Math.abs(x) > MAX_TILE_COORDINATE || Math.abs(z) > MAX_TILE_COORDINATE) return null;
  return { filename, x, z };
}

export function validateTileUpload(filenameValue: string, bytes: Uint8Array): TileUploadResult {
  if (bytes.length === 0) {
    return { ok: false, code: 'empty', message: '瓦片文件不能为空。' };
  }
  if (bytes.length > MAX_TILE_BYTES) {
    return { ok: false, code: 'size', message: '瓦片文件不能超过 8 MB。' };
  }
  const parsed = parseTileFilename(filenameValue);
  if (!parsed) {
    return {
      ok: false,
      code: 'filename',
      message: '文件名必须为 x<X>_z<Z>.png（支持负数），且坐标在合法范围内。',
    };
  }
  const info = inspectImage(bytes);
  if (!info || info.contentType !== 'image/png') {
    return { ok: false, code: 'type', message: '只接受结构合法、内容为 PNG 的瓦片文件。' };
  }
  if (info.width !== TILE_DIMENSION || info.height !== TILE_DIMENSION) {
    return {
      ok: false,
      code: 'dimensions',
      message: `瓦片尺寸必须为 ${TILE_DIMENSION}×${TILE_DIMENSION}，当前为 ${info.width}×${info.height}。`,
    };
  }
  return {
    ok: true,
    filename: parsed.filename,
    x: parsed.x,
    z: parsed.z,
    width: TILE_DIMENSION,
    height: TILE_DIMENSION,
    byteSize: bytes.length,
  };
}
