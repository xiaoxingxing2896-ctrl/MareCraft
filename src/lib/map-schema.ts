export const WORLDS = [
  { id: 'overworld', label: '主世界', short: 'OVERWORLD' },
  { id: 'nether', label: '下界', short: 'NETHER' },
  { id: 'end', label: '末地', short: 'THE END' },
] as const;

export type World = (typeof WORLDS)[number]['id'];

export const MARKER_CATEGORIES = [
  { id: 'spawn', label: '出生点', symbol: '★' },
  { id: 'building', label: '建筑', symbol: '▦' },
  { id: 'farm', label: '农场', symbol: '✿' },
  { id: 'mine', label: '矿洞', symbol: '⛏' },
  { id: 'landmark', label: '地标', symbol: '✦' },
  { id: 'base', label: '基地', symbol: '⌂' },
  { id: 'other', label: '其他', symbol: '◆' },
] as const;

export type MarkerCategory = (typeof MARKER_CATEGORIES)[number]['id'];

export interface TileRow {
  id: string;
  world: World;
  layer: 'base' | 'overlay';
  x: number;
  z: number;
  width: number;
  height: number;
  etag: string;
  is_demo: number;
}

export interface TileView {
  id: string;
  world: World;
  layer: 'base' | 'overlay';
  x: number;
  z: number;
  width: number;
  height: number;
  etag: string;
  isDemo: boolean;
  url: string;
}

export interface MarkerRow {
  id: string;
  world: World;
  x: number;
  z: number;
  title: string;
  description: string;
  category: MarkerCategory;
  icon: string;
  is_public: number;
  owner_id: string;
  owner_username: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface MarkerView {
  id: string;
  world: World;
  x: number;
  z: number;
  title: string;
  description: string;
  category: MarkerCategory;
  icon: string;
  isPublic: boolean;
  ownerId: string;
  ownerUsername: string;
  isDemo: boolean;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export function isWorld(value: string | null | undefined): value is World {
  return WORLDS.some((world) => world.id === value);
}

export function markerCategoryMeta(category: MarkerCategory) {
  return MARKER_CATEGORIES.find((entry) => entry.id === category) ?? MARKER_CATEGORIES[6];
}

