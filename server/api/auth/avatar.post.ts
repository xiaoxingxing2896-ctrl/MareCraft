import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { MAX_AVATAR_BYTES } from '#shared/auth'

export default defineEventHandler(async event => {
  const { id } = requireUser(event)
  rateLimit(event, 'avatar', 10)
  const parts = await readMultipartFormData(event)
  const file = parts?.find(part => part.name === 'file')
  if (!file?.data.length) fail('请选择头像图片')
  if (file.data.length > MAX_AVATAR_BYTES) fail('头像不能超过 5 MB', 413)
  let image: Buffer
  try {
    const source = sharp(file.data, { limitInputPixels: 25_000_000, failOn: 'error' })
    const { format } = await source.metadata()
    if (!['png', 'webp', 'jpeg', 'gif', 'heif'].includes(format)) throw new Error()
    image = await source.rotate().resize(384, 384).webp({ quality: 84 }).timeout({ seconds: 10 }).toBuffer()
  } catch {
    fail('请选择有效的 PNG、JPG、WebP、GIF 或 AVIF 图片')
  }
  const name = randomUUID() + '.webp'
  const db = getDb()
  return transaction(db, () => {
    requireUser(event)
    db.prepare('INSERT OR REPLACE INTO avatars(user_id, name, image) VALUES(?,?,?)').run(id, name, image)
    return { user: setUserAvatar(id, '/api/avatars/' + name) }
  })
})
