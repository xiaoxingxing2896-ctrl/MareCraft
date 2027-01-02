export default defineEventHandler(async event => {
  requireAdmin(event)
  const body = await apiBody(event)
  return publishTransit(body)
})
