import { z } from 'zod'

const coordinate = z.number().min(-100_000).max(100_000)
const point = z.tuple([coordinate, coordinate])
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const ref = z.union([point, id])
const text = z.string().trim().max(100)
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const width = z.number().positive().max(40)
const frame = z.tuple([coordinate, coordinate, coordinate.positive(), coordinate.positive()])
const station = z
  .object({
    id,
    x: coordinate,
    y: coordinate,
    name: text.optional(),
    nameEn: text.optional(),
    code: text.optional(),
    kind: z.enum(['station', 'interchange', 'junction', 'wip']),
    label: z
      .object({
        side: z.enum(['top', 'right', 'bottom', 'left']),
        dx: coordinate.optional(),
        dy: coordinate.optional(),
        size: z.number().min(0.2).max(4).optional()
      })
      .optional(),
    desc: z.string().max(1000).optional(),
    tags: z.array(text).max(20).optional()
  })
  .refine(node => node.name || node.code, '请填写站名或编号')
const line = z.object({
  id,
  name: text.min(1),
  color,
  width,
  badge: point,
  no: text.optional(),
  sub: text.optional(),
  subEn: text.optional(),
  note: text.optional()
})

export const transitSchema = z
  .object({
    meta: z.object({
      title: text.min(1),
      subtitle: text.optional(),
      viewBox: frame,
      credit: text,
      version: z.number().int()
    }),
    nodes: z.array(station).min(1).max(1000),
    lines: z.array(line).min(1).max(100),
    routes: z.array(z.object({ line: id, via: z.array(ref).min(2).max(1000) })).max(500),
    links: z.array(z.object({ line: id, from: ref, to: ref, style: z.enum(['branch', 'dashed']) })).max(1000)
  })
  .superRefine((map, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    const lines = new Set(map.lines.map(l => l.id))
    const nodes = new Set(map.nodes.map(n => n.id))
    if (map.lines.length !== lines.size || map.nodes.length !== nodes.size) issue('线路或站点 ID 重复')
    const aspect = map.meta.viewBox[2] / map.meta.viewBox[3]
    if (aspect < 0.5 || aspect > 5) issue('地图宽高比应在 0.5 到 5 之间')
    for (const segment of [...map.routes, ...map.links]) {
      if (!lines.has(segment.line)) issue('找不到线路 ' + segment.line)
      for (const stop of 'via' in segment ? segment.via : [segment.from, segment.to]) {
        if (typeof stop === 'string' && !nodes.has(stop)) issue('找不到站点 ' + stop)
      }
    }
  })

export type TransitMapData = z.infer<typeof transitSchema>
export type Station = TransitMapData['nodes'][number]
export type TransitLine = TransitMapData['lines'][number]
export interface TransitPublication {
  map: TransitMapData
  revision: number
  updatedAt: string | null
}

export function parseTransitMap(input: unknown) {
  const result = transitSchema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues[0]!
    throw new Error(issue.path.length ? '请检查地图字段 ' + issue.path.join('.') : issue.message)
  }
  return result.data
}
