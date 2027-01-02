export default defineEventHandler(event => {
  requireAdmin(event)
  getDb()
    .prepare('DELETE FROM terrain_tiles WHERE id=?')
    .run(getRouterParam(event, 'id') || '')
  return { ok: true }
})
