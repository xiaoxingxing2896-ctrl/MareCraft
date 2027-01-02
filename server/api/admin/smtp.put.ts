export default defineEventHandler(async event => {
  requireAdmin(event)
  rateLimit(event, 'smtp-config', 10)
  return saveSmtpSettings(await apiBody(event))
})
