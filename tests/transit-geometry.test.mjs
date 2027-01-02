import assert from 'node:assert/strict'
import test from 'node:test'
import { alignStation, buildDiagram, selectionRect, stationsInRect } from '../app/utils/transit-geometry.ts'

function stop(kind, side) {
  const node = { id: 'test', x: 0, y: 0, name: '测试站', kind, label: { side } }
  return buildDiagram({ nodes: [node], lines: [], routes: [], links: [] }).stops[0]
}

test('station outlines follow the marker shape and leave an even gap', () => {
  for (const kind of ['station', 'wip']) assert.equal(stop(kind).capsule, null)
  for (const kind of ['junction', 'interchange']) {
    const { marker, outline } = stop(kind).capsule
    const gap = outline.rx - marker.rx
    assert.ok(gap > 0)
    assert.ok(outline.width > outline.height)
    for (const rect of [marker, outline]) {
      assert.equal(rect.width, -2 * rect.x)
      assert.equal(rect.height, -2 * rect.y)
      assert.equal(rect.height, 2 * rect.rx)
    }
    assert.ok(Math.abs(marker.x - outline.x - gap) < 1e-6)
  }
})

test('each station type respects the label position control', () => {
  for (const kind of ['station', 'junction', 'interchange', 'wip']) {
    const left = stop(kind, 'left').label
    const right = stop(kind, 'right').label
    assert.ok(left.x < 0 && right.x > 0)
    assert.equal(left.anchor, 'end')
    assert.equal(right.anchor, 'start')
    assert.ok(stop(kind, 'top').label.y < 0)
    assert.ok(stop(kind, 'bottom').label.y > 0)
  }
})

test('alignment looks for the nearest other station on each axis independently', () => {
  const nodes = [
    { id: 'moving', x: 100, y: 90 },
    { id: 'further', x: 107, y: 180 },
    { id: 'column', x: 98.5, y: 200 },
    { id: 'row', x: 320, y: 96 }
  ]
  const raw = { x: 100.2, y: 90.4 }
  const both = alignStation('moving', raw, nodes, 8)
  assert.deepEqual([both.x, both.y], [98.5, 96])
  assert.equal(both.guides.length, 2)
  const single = alignStation('moving', raw, nodes, 3)
  assert.deepEqual([single.x, single.y], [98.5, 90])
  assert.equal(single.guides.length, 1)
  for (const tolerance of [1, 0]) {
    assert.deepEqual(alignStation('moving', raw, nodes, tolerance), { x: 100, y: 90, guides: [] })
  }
})

test('marquee selection includes station centers on the edges in either drag direction', () => {
  const nodes = [
    { id: 'a', x: -9, y: 3 },
    { id: 'b', x: 0.5, y: 5 },
    { id: 'c', x: 8, y: 12 },
    { id: 'outside', x: 8.1, y: 5 },
    { id: 'above', x: 4, y: 2 }
  ]
  const box = selectionRect(nodes[2], nodes[0])
  assert.deepEqual(box, { x: -9, y: 3, width: 17, height: 9 })
  assert.deepEqual(box, selectionRect(nodes[0], nodes[2]))
  assert.deepEqual(box, selectionRect({ x: 8, y: 3 }, { x: -9, y: 12 }))
  assert.deepEqual(stationsInRect(nodes, box), ['a', 'b', 'c'])
  assert.deepEqual(stationsInRect(nodes, { ...box, x: 100 }), [])
})

test('drag previews preserve group offsets, move connected paths only for moves and never edit the draft', () => {
  const map = {
    nodes: [
      { id: 'a', x: 4.5, y: 2, kind: 'station', label: { side: 'left' } },
      { id: 'b', x: 16, y: 10, kind: 'junction' },
      { id: 'c', x: 24, y: 4, kind: 'interchange' }
    ],
    lines: [{ id: 'line' }],
    routes: [{ line: 'line', via: ['a', 'b'] }],
    links: [{ line: 'line', from: 'b', to: 'c', style: 'branch' }]
  }
  const before = structuredClone(map)
  const drag = { ids: new Set(['a', 'b']), dx: 8, dy: -5 }
  const moving = buildDiagram(map, { ...drag, copy: false })
  assert.equal(moving.routes[0].d, 'M12.5 -3 L24 5')
  assert.equal(moving.links[0].d, 'M24 5 L24 4')
  assert.equal(moving.stops.length, 3)
  const copying = buildDiagram(map, { ...drag, copy: true })
  const original = buildDiagram(before)
  assert.deepEqual(copying.routes, original.routes)
  assert.deepEqual(copying.links, original.links)
  assert.deepEqual(copying.stops.slice(0, 3), original.stops)
  assert.equal(copying.stops.length, 5)
  assert.equal(new Set(copying.stops.map(s => s.node.id)).size, 5)
  for (const [index, copy] of copying.stops.slice(3).entries()) {
    assert.deepEqual(copy.lines, [])
    assert.deepEqual({ ...copy.node, id: map.nodes[index].id }, moving.stops[index].node)
  }
  assert.deepEqual(map, before)
})
