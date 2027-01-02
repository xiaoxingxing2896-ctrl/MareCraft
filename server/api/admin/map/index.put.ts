export default defineEventHandler(async event => {
  const { source } = await apiBody(event)
  requireAdmin(event)
  if (source !== 'local' && source !== 'public') fail('请选择有效的地图来源')
  getDb().prepare('INSERT OR REPLACE INTO terrain_settings(id,source) VALUES(1,?)').run(source)
  return { source }
})
