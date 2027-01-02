export default defineEventHandler(event => {
  const actor = requireUser(event)
  const id = historyId(getRouterParam(event, 'id'))
  const db = getDb()
  return transaction(db, () => {
    checkHistoryOwner(id, actor, Number(getQuery(event).revision))
    db.prepare('DELETE FROM history_posts WHERE id=?').run(id)
    return { ok: true }
  })
})
