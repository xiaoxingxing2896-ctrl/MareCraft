export default defineEventHandler(event => {
  const { before } = getQuery(event)
  return listHistory(before === undefined ? undefined : historyId(before))
})
