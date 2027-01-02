export default defineEventHandler(async event => {
  requireAdmin(event)
  rateLimit(event, 'smtp-config', 10)
  await verifySmtpConnection(validateSmtpInput(await apiBody(event)))
  return { ok: true }
})
