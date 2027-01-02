import type { Station, TransitLine, TransitMapData } from '#shared/transit'

export type Point = { x: number; y: number }
export type AlignmentGuide = { x1: number; y1: number; x2: number; y2: number }
export type StationDrag = { ids: Set<string>; dx: number; dy: number; copy: boolean }

export function selectionRect(start: Point, end: Point) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x),
    height: Math.abs(start.y - end.y)
  }
}

export function stationsInRect(nodes: Station[], rect: ReturnType<typeof selectionRect>) {
  const { x, y, width, height } = rect
  return nodes.filter(n => n.x >= x && n.x <= x + width && n.y >= y && n.y <= y + height).map(n => n.id)
}

export function translateStation(node: Station, dx: number, dy: number) {
  return { ...node, x: node.x + dx, y: node.y + dy }
}

export function alignStation(id: string, point: Point, nodes: Station[], tolerance: number) {
  const guides: AlignmentGuide[] = []
  let x = Math.round(point.x)
  let y = Math.round(point.y)
  if (tolerance <= 0) return { x, y, guides }

  function closest(axis: keyof Point) {
    const other = axis === 'x' ? 'y' : 'x'
    let best: Point | undefined
    let distance = tolerance
    for (const node of nodes) {
      if (node.id === id) continue
      const delta = Math.abs(node[axis] - point[axis])
      if (delta > distance) continue
      if (delta === distance && best && Math.abs(node[other] - point[other]) >= Math.abs(best[other] - point[other]))
        continue
      best = node
      distance = delta
    }
    return best
  }

  const column = closest('x')
  const row = closest('y')
  if (column) x = column.x
  if (row) y = row.y
  const overhang = 18
  if (column) {
    guides.push({ x1: x, x2: x, y1: Math.min(y, column.y) - overhang, y2: Math.max(y, column.y) + overhang })
  }
  if (row) guides.push({ y1: y, y2: y, x1: Math.min(x, row.x) - overhang, x2: Math.max(x, row.x) + overhang })
  return { x, y, guides }
}

export const stationKinds = {
  station: '普通车站',
  interchange: '换乘站',
  junction: '岔路口',
  wip: '暂未运营'
}

// The outline uses the same end caps as the marker, with a constant gap around the entire shape.
function capsule(halfWidth: number, radius: number) {
  const rect = (w: number, r: number) => ({ x: -w, y: -r, width: 2 * w, height: 2 * r, rx: r })
  return { marker: rect(halfWidth, radius), outline: rect(halfWidth + 2.8, radius + 2.8) }
}
const capsules = {
  junction: capsule(10, 6),
  interchange: capsule(12, 6.4),
  station: null,
  wip: null
}

function curvedPath(points: Point[]) {
  const first = points[0]!
  let d = `M${first.x} ${first.y}`
  for (let i = 1; i < points.length; ++i) {
    const point = points[i]!
    const previous = points[i - 1]!
    const next = points[i + 1]
    if (!next) return d + ` L${point.x} ${point.y}`
    const ax = previous.x - point.x
    const ay = previous.y - point.y
    const bx = next.x - point.x
    const by = next.y - point.y
    if (ax * by === ay * bx) {
      d += ` L${point.x} ${point.y}`
      continue
    }
    const a = Math.hypot(ax, ay)
    const b = Math.hypot(bx, by)
    const r = Math.min(10, a / 2, b / 2)
    d += ` L${point.x + (ax * r) / a} ${point.y + (ay * r) / a} Q${point.x} ${point.y} ${point.x + (bx * r) / b} ${point.y + (by * r) / b}`
  }
  return d
}

function labelFor(node: Station) {
  const { side = 'right', size = 1, dx = 0, dy = 0 } = node.label ?? {}
  const junction = node.kind === 'junction'
  const offset = junction ? 11 : 10
  const en = 5.9 * size
  const x = dx + (side === 'right' ? offset : side === 'left' ? -offset : 0)
  const y = dy + (side === 'top' ? -10 - en : side === 'bottom' ? 16 : junction ? 12.5 : -1.5)
  const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle'
  return { x, y, enY: side === 'top' ? dy - 8 : y + en + 1.4, zh: (junction ? 6.4 : 8.6) * size, en, anchor }
}

export function buildDiagram(map: TransitMapData, moving?: StationDrag) {
  let nodes = map.nodes
  if (moving) {
    const { ids, dx, dy, copy } = moving
    if (copy) {
      const preview = nodes
        .filter(n => ids.has(n.id))
        .map(n => ({ ...translateStation(n, dx, dy), id: 'preview:' + n.id }))
      nodes = nodes.concat(preview)
    } else {
      nodes = nodes.map(n => (ids.has(n.id) ? translateStation(n, dx, dy) : n))
    }
  }
  const points = new Map(nodes.map(node => [node.id, node]))
  const lines = new Map(map.lines.map(line => [line.id, line]))
  const membership = new Map(nodes.map(node => [node.id, new Set<TransitLine>()]))
  function resolve(value: string | [number, number], line: TransitLine): Point {
    if (typeof value !== 'string') return { x: value[0], y: value[1] }
    membership.get(value)!.add(line)
    return points.get(value)!
  }
  const routes = map.routes.map(route => {
    const line = lines.get(route.line)!
    return { line, d: curvedPath(route.via.map(stop => resolve(stop, line))) }
  })
  const links = map.links.map(link => {
    const line = lines.get(link.line)!
    return {
      line,
      dashed: link.style === 'dashed',
      d: curvedPath([resolve(link.from, line), resolve(link.to, line)])
    }
  })
  const stops = nodes.map(node => ({
    node,
    lines: [...membership.get(node.id)!],
    label: labelFor(node),
    capsule: capsules[node.kind],
    title: [node.name || node.code, node.nameEn].filter(Boolean).join(' / ')
  }))
  return { routes, links, stops }
}
