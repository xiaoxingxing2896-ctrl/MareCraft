import type { Terrain } from '#shared/world'
export default defineEventHandler(async (event): Promise<Terrain> => {
  const world = worldName(getQuery(event).world)
  const source = terrainSource()
  if (source === 'local') return { source, tiles: localTiles(world) }
  try {
    return { source, tiles: await publicTiles(world) }
  } catch {
    fail('公开地形暂时无法读取，请重试', 502)
  }
})
