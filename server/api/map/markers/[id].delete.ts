export default defineEventHandler(event => {
  const actor = requireUser(event)
  const id = Number(getRouterParam(event, 'id'))
  const db = getDb()
  return transaction(db, () => {
    checkMarkerOwner(id, actor, Number(getQuery(event).revision))
    db.prepare('DELETE FROM map_markers WHERE id=?').run(id)
    return { ok: true }
  })
})
