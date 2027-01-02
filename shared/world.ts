export const worlds = ['overworld', 'nether', 'end'] as const
export type World = (typeof worlds)[number]
export const worldNames = { overworld: '主世界', nether: '下界', end: '末地' }
export const worldOptions = worlds.map(value => ({ value, label: worldNames[value] }))
export const tileSize = 1024
export const tileMaxBytes = 10 * 1024 * 1024
export const coordinateLimit = 30_000_000
export const categories = [
  { value: 'spawn', label: '出生点', icon: '🏠', color: '#df454d' },
  { value: 'building', label: '建筑', icon: '🏰', color: '#8654db' },
  { value: 'farm', label: '农场', icon: '🌾', color: '#278452' },
  { value: 'mine', label: '矿洞', icon: '⛏️', color: '#916629' },
  { value: 'landmark', label: '地标', icon: '📍', color: '#2563eb' },
  { value: 'shop', label: '商店', icon: '🏪', color: '#bf3989' },
  { value: 'other', label: '其他', icon: '📌', color: '#667586' }
]
export function categoryFor(value: string) {
  return categories.find(item => item.value === value) || categories.at(-1)!
}
export interface Coords {
  x: number
  z: number
}
export interface MapTile extends Coords {
  url: string
}
export type TerrainSource = 'public' | 'local'
export interface Terrain {
  source: TerrainSource
  tiles: MapTile[]
}
export interface MarkerInput extends Coords {
  world: World
  title: string
  description: string
  icon: string
  category: string
  isPublic: boolean
}
export interface WorldMarker extends MarkerInput {
  id: number
  author: string
  authorId: number
  revision: number
}
