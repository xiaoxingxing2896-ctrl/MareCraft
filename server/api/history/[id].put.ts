export default defineEventHandler(async event => {
  const body = await apiBody(event)
  return saveHistory(requireUser(event), body, historyId(getRouterParam(event, 'id')))
})
