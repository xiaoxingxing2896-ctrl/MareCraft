export default defineEventHandler(event => {
  const { id } = requireUser(event)
  const db = getDb()
  return transaction(db, () => {
    db.prepare('DELETE FROM avatars WHERE user_id = ?').run(id)
    return { user: setUserAvatar(id, '') }
  })
})
