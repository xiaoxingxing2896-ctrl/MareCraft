export default defineEventHandler(async event => {
  requireAdmin(event)
  rateLimit(event, 'oauth-config', 10)
  return saveOAuthSettings(await apiBody(event))
})
