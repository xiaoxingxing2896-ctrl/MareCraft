import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import type { HistoryPhoto } from '#shared/history'

export default defineEventHandler(async (event): Promise<HistoryPhoto> => {
  const actor = requireUser(event)
  rateLimit(event, 'history-images', 60)
  const { image, width, height, name } = await readUploadedImage(event)
  const thumbnail = await sharp(image)
    .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
  const id = randomUUID()
  const db = getDb()
  return transaction(db, () => {
    requireUser(event)
    db.prepare('DELETE FROM history_images WHERE post_id IS NULL AND created_at<?').run(Date.now() - 86_400_000)
    const pending = db
      .prepare('SELECT COUNT(*) AS n FROM history_images WHERE post_id IS NULL AND owner_id=?')
      .get(actor.id)!
    if (Number(pending.n) >= 36) fail('待发布的图片过多，请稍后再试', 429)
    db.prepare(
      'INSERT INTO history_images(id,owner_id,created_at,name,width,height,image,thumbnail) VALUES(?,?,?,?,?,?,?,?)'
    ).run(id, actor.id, Date.now(), name, width, height, image, thumbnail)
    return { id, name, width, height }
  })
})
