import initialData from '#shared/nether-map.json'
import { parseTransitMap, type TransitPublication } from '#shared/transit'

const originalMap = parseTransitMap(initialData)

export function getTransit(): TransitPublication {
  const row = getDb().prepare('SELECT body, revision, updated_at FROM transit WHERE id=1').get()
  if (!row) return { map: originalMap, revision: 0, updatedAt: null }
  return {
    map: parseTransitMap(JSON.parse(String(row.body))),
    revision: Number(row.revision),
    updatedAt: String(row.updated_at)
  }
}

export function publishTransit(input: Record<string, unknown>) {
  let map
  try {
    map = parseTransitMap(input.map)
  } catch (error) {
    fail((error as Error).message)
  }
  const db = getDb()
  return transaction(db, () => {
    const current = getTransit()
    if (input.revision !== current.revision) fail('地图已被更新，请先导出草稿，再刷新页面', 409)
    db.prepare(
      `INSERT INTO transit(id,body,revision,updated_at) VALUES(1,?,1,?)
      ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=transit.revision+1,updated_at=excluded.updated_at`
    ).run(JSON.stringify(map), new Date().toISOString())
    return getTransit()
  })
}
