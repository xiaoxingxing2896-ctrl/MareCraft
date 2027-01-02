export default defineEventHandler(async event => {
  const body = await apiBody(event)
  return saveMarker(requireUser(event), body, Number(getRouterParam(event, 'id')))
})
