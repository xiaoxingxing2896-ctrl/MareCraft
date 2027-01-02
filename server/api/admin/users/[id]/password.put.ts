export default defineEventHandler(async event => {
  const actor = requireAdmin(event)
  const id = adminUserId(getRouterParam(event, 'id'))
  return { user: resetAdminUserPassword(id, await apiBody(event), actor) }
})
