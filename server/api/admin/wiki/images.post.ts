import { randomUUID } from 'node:crypto'

export default defineEventHandler(async event => {
  requireAdmin(event)
  rateLimit(event, 'wiki-images', 60)
  const { image } = await readUploadedImage(event)
  const actor = requireAdmin(event)
  const id = randomUUID()
  const db = getDb()
  const now = Date.now()
  return transaction(db, () => {
    // A draft is local to the browser. Keep uploads for 30 days to allow restoring it.
    db.prepare('DELETE FROM wiki_images WHERE private_since < ?').run(now - 30 * 86_400_000)
    db.prepare('INSERT INTO wiki_images(id,owner_id,private_since,image) VALUES(?,?,?,?)').run(id, actor.id, now, image)
    return { url: wikiImagePath + id }
  })
})
