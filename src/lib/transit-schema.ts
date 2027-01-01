import rawDemoDocument from '../../data/transit-demo.json';

export type TransitLineKind = 'main' | 'branch';
export type TransitStationKind = 'station' | 'junction';
export type TransitStationStatus = 'open' | 'closed';

export interface TransitLine {
  id: string;
  name: string;
  color: string;
  kind: TransitLineKind;
  stationIds: string[];
}

export interface TransitStation {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: TransitStationKind;
  status: TransitStationStatus;
}

export interface TransitDocument {
  isDemo: boolean;
  canvas: { width: number; height: number };
  lines: TransitLine[];
  stations: TransitStation[];
}

export interface TransitValidation {
  value?: TransitDocument;
  errors: string[];
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value: unknown, field: string, max: number, errors: string[]): string | null {
  if (typeof value !== 'string') {
    errors.push(`${field} 必须是文本。`);
    return null;
  }
  const text = value.trim();
  if (text.length === 0) {
    errors.push(`${field} 不能为空。`);
    return null;
  }
  if (Array.from(text).length > max) {
    errors.push(`${field} 最多 ${max} 个字符。`);
    return null;
  }
  return text;
}

export function validateTransitDocument(input: unknown): TransitValidation {
  const errors: string[] = [];
  if (!isRecord(input)) return { errors: ['交通数据必须是对象。'] };
  if (typeof input.isDemo !== 'boolean') errors.push('isDemo 必须是布尔值。');

  let canvasWidth = 0;
  let canvasHeight = 0;
  if (!isRecord(input.canvas)) {
    errors.push('缺少画布尺寸。');
  } else {
    const { width, height } = input.canvas;
    if (
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 400 ||
      width > 4000 ||
      height < 300 ||
      height > 4000
    ) {
      errors.push('画布尺寸必须在 400×300 到 4000×4000 之间。');
    } else {
      canvasWidth = width;
      canvasHeight = height;
    }
  }

  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 20) {
    errors.push('线路数量必须在 1–20 条之间。');
  }
  if (!Array.isArray(input.stations) || input.stations.length < 1 || input.stations.length > 200) {
    errors.push('站点数量必须在 1–200 个之间。');
  }
  if (errors.length > 0 && (!Array.isArray(input.lines) || !Array.isArray(input.stations))) {
    return { errors };
  }

  const stationIds = new Set<string>();
  const stations: TransitStation[] = [];
  for (const [index, raw] of (Array.isArray(input.stations) ? input.stations : []).entries()) {
    if (!isRecord(raw)) {
      errors.push(`第 ${index + 1} 个站点格式错误。`);
      continue;
    }
    const prefix = `第 ${index + 1} 个站点`;
    const id = typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : null;
    if (!id) errors.push(`${prefix} ID 格式错误。`);
    if (id && stationIds.has(id)) errors.push(`站点 ID 重复：${id}。`);
    const name = cleanText(raw.name, `${prefix}名称`, 60, errors);
    if (raw.kind !== 'station' && raw.kind !== 'junction') errors.push(`${prefix}类型错误。`);
    if (raw.status !== 'open' && raw.status !== 'closed') errors.push(`${prefix}状态错误。`);
    if (
      typeof raw.x !== 'number' ||
      typeof raw.y !== 'number' ||
      !Number.isFinite(raw.x) ||
      !Number.isFinite(raw.y) ||
      raw.x < 0 ||
      raw.x > canvasWidth ||
      raw.y < 0 ||
      raw.y > canvasHeight
    ) {
      errors.push(`${prefix}坐标超出画布范围。`);
    }
    if (id && name && canvasWidth > 0 && canvasHeight > 0) {
      stationIds.add(id);
      stations.push({
        id,
        name,
        x: Math.round((raw.x as number) * 100) / 100,
        y: Math.round((raw.y as number) * 100) / 100,
        kind: raw.kind as TransitStationKind,
        status: raw.status as TransitStationStatus,
      });
    }
  }

  const lineIds = new Set<string>();
  const referencedStations = new Set<string>();
  const lines: TransitLine[] = [];
  for (const [index, raw] of (Array.isArray(input.lines) ? input.lines : []).entries()) {
    if (!isRecord(raw)) {
      errors.push(`第 ${index + 1} 条线路格式错误。`);
      continue;
    }
    const prefix = `第 ${index + 1} 条线路`;
    const id = typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : null;
    if (!id) errors.push(`${prefix} ID 格式错误。`);
    if (id && lineIds.has(id)) errors.push(`线路 ID 重复：${id}。`);
    const name = cleanText(raw.name, `${prefix}名称`, 60, errors);
    if (typeof raw.color !== 'string' || !COLOR_PATTERN.test(raw.color)) {
      errors.push(`${prefix}颜色必须是 #RRGGBB。`);
    }
    if (raw.kind !== 'main' && raw.kind !== 'branch') errors.push(`${prefix}类型错误。`);
    if (!Array.isArray(raw.stationIds) || raw.stationIds.length < 2 || raw.stationIds.length > 100) {
      errors.push(`${prefix}至少需要 2 个站点，且不超过 100 个。`);
    } else {
      const seen = new Set<string>();
      for (const stationId of raw.stationIds) {
        if (typeof stationId !== 'string' || !stationIds.has(stationId)) {
          errors.push(`${prefix}引用了不存在的站点。`);
          continue;
        }
        if (seen.has(stationId)) {
          errors.push(`${prefix}重复使用了站点 ${stationId}。`);
          continue;
        }
        seen.add(stationId);
        referencedStations.add(stationId);
      }
    }
    if (id && name && typeof raw.color === 'string' && COLOR_PATTERN.test(raw.color)) {
      lineIds.add(id);
      lines.push({
        id,
        name,
        color: raw.color,
        kind: raw.kind as TransitLineKind,
        stationIds: Array.isArray(raw.stationIds)
          ? raw.stationIds.filter((stationId): stationId is string => typeof stationId === 'string')
          : [],
      });
    }
  }

  for (const station of stations) {
    if (!referencedStations.has(station.id)) errors.push(`站点 ${station.name} 没有属于任何线路。`);
  }

  if (errors.length > 0) return { errors };
  return {
    errors,
    value: {
      isDemo: input.isDemo as boolean,
      canvas: { width: canvasWidth, height: canvasHeight },
      lines,
      stations,
    },
  };
}

export function stationsById(document: TransitDocument): Map<string, TransitStation> {
  return new Map(document.stations.map((station) => [station.id, station]));
}

export function lineIdsForStation(document: TransitDocument, stationId: string): string[] {
  return document.lines
    .filter((line) => line.stationIds.includes(stationId))
    .map((line) => line.id);
}

const demoValidation = validateTransitDocument(rawDemoDocument);
if (!demoValidation.value) {
  throw new Error(`Invalid bundled transit demo data: ${demoValidation.errors.join('; ')}`);
}
export const demoTransitDocument: TransitDocument = demoValidation.value;

