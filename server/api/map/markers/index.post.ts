export default defineEventHandler(async event => {
  rateLimit(event, 'marker-create', 50)
  const body = await apiBody(event)
  return saveMarker(requireUser(event), body)
})
