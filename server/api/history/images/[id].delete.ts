export default defineEventHandler(event => {
  const actor = requireUser(event)
  getDb()
    .prepare('DELETE FROM history_images WHERE id=? AND owner_id=? AND post_id IS NULL')
    .run(getRouterParam(event, 'id') || '', actor.id)
  return { ok: true }
})
