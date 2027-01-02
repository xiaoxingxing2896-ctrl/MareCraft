import { z } from 'zod'
import type { AuthUser } from '#shared/auth'
import {
  worlds,
  categories,
  coordinateLimit,
  type TerrainSource,
  type World,
  type MapTile,
  type WorldMarker
} from '#shared/world'

export function worldName(value: unknown): World {
  if (value === undefined) return 'overworld'
  if (!worlds.includes(value as World)) fail('世界不存在')
  return value as World
}
export function terrainSource(): TerrainSource {
  return getDb().prepare('SELECT source FROM terrain_settings WHERE id=1').get()?.source === 'local'
    ? 'local'
    : 'public'
}
export function localTiles(world: World): MapTile[] {
  return getDb()
    .prepare('SELECT id,x,z FROM terrain_tiles WHERE world=? ORDER BY z,x')
    .all(world)
    .map(row => ({ x: Number(row.x), z: Number(row.z), url: '/api/map/tiles/' + row.id }))
}
const coordinate = z.number().int().min(-coordinateLimit).max(coordinateLimit)
const tileIndex = z.array(z.object({ x: coordinate, z: coordinate, url: z.string().startsWith('/tiles/') }))
const origin = 'https://mmap.worldeternal.xyz'
export const publicTiles = defineCachedFunction(
  async (world: World): Promise<MapTile[]> => {
    const data = await $fetch<unknown>(origin + '/api/tiles', {
      query: world === 'overworld' ? {} : { world },
      timeout: 10000,
      retry: 0
    })
    const parsed = tileIndex.parse(data)
    return parsed.map(({ x, z, url }) => ({ x, z, url: origin + url }))
  },
  { name: 'marecraft-terrain', maxAge: 300, swr: true, getKey: world => world }
)

const markerInput = z.object({
  world: z.enum(worlds),
  x: coordinate,
  z: coordinate,
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).default(''),
  icon: z
    .string()
    .trim()
    .refine(value => Array.from(value).length <= 3)
    .default(''),
  category: z.string().refine(value => categories.some(c => c.value === value)),
  isPublic: z.boolean(),
  revision: z.number().int().nonnegative().optional()
})
export function listMarkers(world: World, user: AuthUser | null): WorldMarker[] {
  const rows = getDb()
    .prepare(
      `
    SELECT m.id,m.world,m.x,m.z,m.title,m.category,m.icon,m.description,m.is_public,
      m.author_id AS authorId,u.username AS author,m.revision
    FROM map_markers m JOIN users u ON u.id=m.author_id
    WHERE m.world=? AND (m.is_public=1 OR m.author_id=?) ORDER BY m.id DESC
  `
    )
    .all(world, user?.id ?? 0)
  return rows.map(({ is_public, ...row }) => ({ ...row, isPublic: !!is_public })) as WorldMarker[]
}
export function checkMarkerOwner(id: number, actor: AuthUser, revision: unknown) {
  if (!Number.isSafeInteger(id) || id < 1) fail('标注编号无效')
  const row = getDb().prepare('SELECT author_id,is_public,revision FROM map_markers WHERE id=?').get(id)
  if (!row || (!row.is_public && row.author_id !== actor.id)) fail('标注不存在', 404)
  if (row.author_id !== actor.id && actor.role !== 'admin') fail('只能管理自己的标注', 403)
  if (row.revision !== revision) fail('该标注已被修改，请刷新地图', 409)
}
export function saveMarker(actor: AuthUser, input: unknown, id?: number) {
  const result = markerInput.safeParse(input)
  if (!result.success) fail('请检查标注的标题、坐标、类别和图标')
  const { world, x, z, title, category, description, icon, isPublic, revision } = result.data
  const db = getDb()
  return transaction(db, () => {
    if (id !== undefined) {
      checkMarkerOwner(id, actor, revision)
      db.prepare(
        `UPDATE map_markers SET world=?,x=?,z=?,title=?,category=?,description=?,icon=?,is_public=?,revision=revision+1 WHERE id=?`
      ).run(world, x, z, title, category, description, icon, Number(isPublic), id)
      return { id }
    }
    const inserted = db
      .prepare(
        `INSERT INTO map_markers(world,x,z,title,category,description,icon,is_public,author_id) VALUES(?,?,?,?,?,?,?,?,?)`
      )
      .run(world, x, z, title, category, description, icon, Number(isPublic), actor.id)
    return { id: Number(inserted.lastInsertRowid) }
  })
}
