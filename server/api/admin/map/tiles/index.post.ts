import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { coordinateLimit, tileSize, tileMaxBytes } from '#shared/world'

export default defineEventHandler(async event => {
  requireAdmin(event)
  const query = getQuery(event)
  const world = worldName(query.world)
  if (![query.x, query.z].every(v => typeof v === 'string' && /^-?\d+$/.test(v))) fail('请提供有效的瓦片坐标')
  const x = Number(query.x)
  const z = Number(query.z)
  if (![x, z].every(v => Number.isSafeInteger(v) && Math.abs(v) <= coordinateLimit)) fail('请提供有效的瓦片坐标')
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'file')
  if (!file?.data.length || file.data.length > tileMaxBytes) fail('请选择 10 MB 以内的图片')
  let image: Buffer
  try {
    const input = sharp(file.data, { limitInputPixels: tileSize * tileSize, failOn: 'error' })
    const info = await input.metadata()
    if (info.width !== tileSize || info.height !== tileSize || !['png', 'webp', 'jpeg'].includes(info.format))
      throw new Error()
    image = await input.png().toBuffer()
  } catch {
    fail('瓦片必须为 1024 × 1024 的 PNG、WebP 或 JPEG 图片')
  }
  requireAdmin(event)
  const db = getDb()
  const id = randomUUID()
  return transaction(db, () => {
    const old = db.prepare('SELECT id FROM terrain_tiles WHERE world=? AND x=? AND z=?').get(world, x, z)
    if (query.replace !== old?.id) fail('此坐标已有瓦片，请确认后再替换', 409)
    db.prepare('INSERT OR REPLACE INTO terrain_tiles(id,world,x,z,image) VALUES(?,?,?,?,?)').run(id, world, x, z, image)
    return { id }
  })
})
