export default defineEventHandler(event => {
  requireAdmin(event)
  const tiles = getDb().prepare('SELECT id,world,x,z FROM terrain_tiles ORDER BY world,z,x').all() as {
    id: string
    world: string
    x: number
    z: number
  }[]
  return { source: terrainSource(), tiles }
})
