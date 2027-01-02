export default defineEventHandler(async event => {
  rateLimit(event, 'history-create', 30)
  const body = await apiBody(event)
  return saveHistory(requireUser(event), body)
})
