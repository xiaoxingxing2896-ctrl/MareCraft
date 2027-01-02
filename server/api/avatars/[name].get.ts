export default defineEventHandler(event => {
  const name = getRouterParam(event, 'name') || ''
  const row = getDb().prepare('SELECT image FROM avatars WHERE name=?').get(name)
  if (!row) fail('头像不存在', 404)
  setHeader(event, 'Content-Type', 'image/webp')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  return Buffer.from(row.image as Uint8Array)
})
