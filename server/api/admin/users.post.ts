export default defineEventHandler(async event => {
  requireAdmin(event)
  return { user: createAdminUser(await apiBody(event)) }
})
