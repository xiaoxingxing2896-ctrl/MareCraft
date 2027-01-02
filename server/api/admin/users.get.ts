export default defineEventHandler(event => {
  requireAdmin(event)
  return listAdminUsers(getQuery(event))
})
