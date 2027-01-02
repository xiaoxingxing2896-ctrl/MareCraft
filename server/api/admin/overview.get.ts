export default defineEventHandler(event => {
  requireAdmin(event)
  const { map, updatedAt } = getTransit()
  const stats = userStats()
  return { stats, lines: map.lines.length, nodes: map.nodes.length, updatedAt }
})
