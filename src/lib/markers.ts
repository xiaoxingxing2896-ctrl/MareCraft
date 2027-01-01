import {
  MARKER_CATEGORIES,
  WORLDS,
  type MarkerCategory,
  type MarkerRow,
  type World,
} from './map-schema';

export const MAX_MARKER_TITLE = 80;
export const MAX_MARKER_DESCRIPTION = 500;
export const MAX_MARKER_ICON = 3;

export interface MarkerValues {
  world: World;
  x: number;
  z: number;
  title: string;
  description: string;
  category: MarkerCategory;
  icon: string;
  isPublic: boolean;
  isDemo: boolean;
}

export interface MarkerValidationResult {
  value?: MarkerValues;
  errors: Record<string, string>;
}

function countCharacters(value: string): number {
  return Array.from(value).length;
}

function parseCoordinate(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function sanitizeIcon(value: string): string {
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, '').trim())
    .slice(0, MAX_MARKER_ICON)
    .join('');
}

function isMarkerCategory(value: unknown): value is MarkerCategory {
  return typeof value === 'string' && MARKER_CATEGORIES.some((category) => category.id === value);
}

function isWorldValue(value: unknown): value is World {
  return typeof value === 'string' && WORLDS.some((world) => world.id === value);
}

export function validateMarkerInput(
  input: Record<string, unknown>,
  base?: MarkerRow | null,
): MarkerValidationResult {
  const errors: Record<string, string> = {};
  const has = (key: string) => Object.prototype.hasOwnProperty.call(input, key);

  let world: World | undefined;
  if (has('world')) {
    if (!isWorldValue(input.world)) errors.world = '未知的地图维度。';
    else world = input.world;
  } else if (base) {
    world = base.world;
  } else {
    errors.world = '缺少地图维度。';
  }

  let x: number | undefined;
  if (has('x')) {
    const parsed = parseCoordinate(input.x);
    if (parsed === null) errors.x = 'X 坐标必须是安全整数。';
    else x = parsed;
  } else if (base) x = base.x;
  else errors.x = '缺少 X 坐标。';

  let z: number | undefined;
  if (has('z')) {
    const parsed = parseCoordinate(input.z);
    if (parsed === null) errors.z = 'Z 坐标必须是安全整数。';
    else z = parsed;
  } else if (base) z = base.z;
  else errors.z = '缺少 Z 坐标。';

  let title: string | undefined;
  if (has('title')) {
    if (typeof input.title !== 'string') errors.title = '标题必须是文本。';
    else {
      title = input.title.trim();
      if (title.length === 0) errors.title = '标题不能为空。';
      else if (countCharacters(title) > MAX_MARKER_TITLE) {
        errors.title = `标题最多 ${MAX_MARKER_TITLE} 个字符。`;
      }
    }
  } else if (base) title = base.title;
  else errors.title = '缺少标题。';

  let description: string | undefined;
  if (has('description')) {
    if (typeof input.description !== 'string') errors.description = '描述必须是文本。';
    else {
      description = input.description.trim();
      if (countCharacters(description) > MAX_MARKER_DESCRIPTION) {
        errors.description = `描述最多 ${MAX_MARKER_DESCRIPTION} 个字符。`;
      }
    }
  } else description = base?.description ?? '';

  let category: MarkerCategory | undefined;
  if (has('category')) {
    if (!isMarkerCategory(input.category)) errors.category = '未知的标注类别。';
    else category = input.category;
  } else if (base) category = base.category;
  else errors.category = '缺少标注类别。';

  let icon: string | undefined;
  if (has('icon')) {
    if (typeof input.icon !== 'string') errors.icon = '图标必须是文本。';
    else icon = sanitizeIcon(input.icon);
  } else icon = base?.icon ?? '';

  let isPublic: boolean | undefined;
  if (has('isPublic')) {
    if (typeof input.isPublic !== 'boolean') errors.isPublic = '公开状态必须是布尔值。';
    else isPublic = input.isPublic;
  } else if (base) isPublic = base.is_public === 1;
  else isPublic = true;

  if (Object.keys(errors).length > 0) return { errors };

  return {
    errors,
    value: {
      world: world as World,
      x: x as number,
      z: z as number,
      title: title as string,
      description: description as string,
      category: category as MarkerCategory,
      icon: icon as string,
      isPublic: isPublic as boolean,
      isDemo: base?.is_demo === 1,
    },
  };
}
