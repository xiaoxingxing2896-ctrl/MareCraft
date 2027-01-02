export default defineEventHandler(async event => {
  requireAdmin(event)
  const body = await apiBody(event)
  return publishWiki(body, requireAdmin(event).id, getRequestURL(event).origin)
})
