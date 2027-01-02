export default defineEventHandler(event => {
  const id = getRouterParam(event, 'id') || ''
  const column = getQuery(event).thumb === '1' ? 'thumbnail' : 'image'
  const row = getDb().prepare(`SELECT ${column} AS data FROM history_images WHERE id=? AND post_id IS NOT NULL`).get(id)
  if (!row) fail('图片不存在', 404)
  setHeader(event, 'Content-Type', 'image/webp')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  return Buffer.from(row.data as Uint8Array)
})
