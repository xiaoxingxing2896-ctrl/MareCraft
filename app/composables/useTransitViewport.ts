import type { Station, TransitMapData } from '#shared/transit'
import {
  alignStation,
  selectionRect,
  stationsInRect,
  type AlignmentGuide,
  type Point,
  type StationDrag
} from '~/utils/transit-geometry'

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const origin = () => ({ x: 0, y: 0, scale: 1 })

export function useTransitViewport(
  svg: Ref<SVGSVGElement | null>,
  map: () => TransitMapData,
  selection: Ref<string[]>,
  onMove: (drag: StationDrag) => void,
  onContext?: (event: MouseEvent, point: Point) => void
) {
  const view = ref(origin())
  const motion = useMapZoom(
    () => view.value,
    next => {
      view.value = next
    },
    0.6,
    9
  )
  const transform = computed(() => `translate(${view.value.x} ${view.value.y}) scale(${view.value.scale})`)
  let beforeSelection: ReturnType<typeof origin> | undefined
  const rightInset = ref(0)
  const center = computed(() => {
    const [x, y, w, h] = map().meta.viewBox
    return { x: x + (w - rightInset.value) / 2, y: y + h / 2 }
  })
  const pointers = new Map<number, Point>()
  const moving = shallowRef<StationDrag>()
  const box = shallowRef<ReturnType<typeof selectionRect>>()
  const highlighted = computed(() => new Set(box.value ? stationsInRect(map().nodes, box.value) : selection.value))
  const guides = shallowRef<AlignmentGuide[]>([])
  const dragging = ref(false)
  let start: Point | undefined
  let station: Station | undefined
  let dragIds = new Set<string>()
  let boxing = false
  let duplicate = false
  let moved = false
  let held = false
  let pressTimer: ReturnType<typeof setTimeout> | undefined
  const cancelPress = () => clearTimeout(pressTimer)
  function dragStation(now: Point, align: boolean) {
    if (!station || !start) return
    const scale = view.value.scale
    const raw = { x: station.x + (now.x - start.x) / scale, y: station.y + (now.y - start.y) / scale }
    // Keep the snap distance at eight screen pixels, independent of the diagram size or zoom.
    const tolerance = align ? 8 / (scale * (svg.value?.getScreenCTM()?.a || 1)) : 0
    const targets = align ? map().nodes.filter(node => !dragIds.has(node.id)) : []
    const result = alignStation(station.id, raw, targets, tolerance)
    moving.value = { ids: dragIds, dx: result.x - station.x, dy: result.y - station.y, copy: duplicate }
    guides.value = result.guides
  }
  function shift(event: KeyboardEvent) {
    if (event.key !== 'Shift' || event.repeat || !moving.value) return
    const now = pointers.values().next().value
    if (now) dragStation(now, event.shiftKey)
  }
  function cancelDrag() {
    boxing = false
    box.value = moving.value = undefined
    guides.value = []
    station = undefined
  }
  function escape() {
    if (!boxing && !moving.value) return false
    cancelDrag()
    held = moved = true
    return true
  }
  onMounted(() => {
    if (!onContext) return
    window.addEventListener('keydown', shift)
    window.addEventListener('keyup', shift)
  })
  onBeforeUnmount(() => {
    cancelPress()
    window.removeEventListener('keydown', shift)
    window.removeEventListener('keyup', shift)
  })

  function contextMenu(event: MouseEvent) {
    if (!onContext) return
    event.preventDefault()
    // Touch uses our own timer, even on browsers that also synthesize a context menu.
    if (pointers.size || (event as PointerEvent).pointerType === 'touch' || (held && event.button !== 2)) return
    onContext(event, unproject(local(event)))
  }

  function local(event: MouseEvent) {
    const matrix = svg.value!.getScreenCTM()!.inverse()
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix)
  }
  function unproject(p: Point) {
    const { x, y, scale } = view.value
    return { x: (p.x - x) / scale, y: (p.y - y) / scale }
  }
  function zoom(factor: number) {
    if (!pointers.size) motion.zoomBy(factor, center.value)
  }
  function wheel(event: WheelEvent) {
    if (!pointers.size) motion.wheel(event, local(event))
  }
  function focus(point: Point, panelSpace: number, animate = true) {
    // Convert the sidebar's CSS pixels into SVG units, including the viewBox letterboxing.
    const pixelsPerUnit = svg.value?.getScreenCTM()?.a || 1
    rightInset.value = panelSpace / pixelsPerUnit
    beforeSelection ??= { ...view.value }
    const scale = Math.min(9, Math.max(beforeSelection.scale * 1.3, 2.4, 1.8 / pixelsPerUnit))
    motion.moveTo({ x: center.value.x - point.x * scale, y: center.value.y - point.y * scale, scale }, animate, 360)
  }
  function restore() {
    if (!beforeSelection) return
    rightInset.value = 0
    motion.moveTo(beforeSelection, true, 300)
    beforeSelection = undefined
  }
  function reset() {
    beforeSelection = undefined
    rightInset.value = 0
    motion.moveTo(origin())
  }
  function down(event: PointerEvent, stop?: Station) {
    motion.cancel()
    cancelPress()
    if (event.button !== 0 || pointers.size >= 2) return
    if (!pointers.size) {
      held = false
      moved = false
      start = local(event)
      station = stop
      const modifier = onContext && (event.ctrlKey || event.metaKey)
      const inGroup = stop && selection.value.length > 1 && selection.value.includes(stop.id)
      dragIds = new Set(inGroup ? selection.value : stop ? [stop.id] : [])
      duplicate = !!(modifier && inGroup)
      boxing = !!modifier && !duplicate
      if (modifier) svg.value?.focus({ preventScroll: true })
      if (onContext && event.pointerType === 'touch') {
        const point = unproject(start)
        pressTimer = setTimeout(() => {
          held = moved = true
          onContext(event, point)
        }, 520)
      }
    } else {
      moved = true
      cancelDrag()
    }
    pointers.set(event.pointerId, local(event))
    ;(event.target as Element).setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent) {
    const old = pointers.get(event.pointerId)
    if (!old || !start || held) return
    const now = local(event)
    const threshold = event.pointerType === 'touch' ? 8 : 3
    if (!moved && distance(start, now) * svg.value!.getScreenCTM()!.a < threshold) return
    cancelPress()
    dragging.value = moved = true
    pointers.set(event.pointerId, now)
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)![1]
      const ratio = distance(now, other) / Math.max(distance(old, other), 0.01)
      motion.zoomBy(ratio, midpoint(old, other), midpoint(now, other), false)
    } else if (boxing) {
      box.value = selectionRect(unproject(start), unproject(now))
    } else if (station) {
      dragStation(now, event.shiftKey)
    } else {
      view.value.x += now.x - old.x
      view.value.y += now.y - old.y
    }
  }
  function up(event: PointerEvent) {
    cancelPress()
    if (!pointers.delete(event.pointerId) || pointers.size) return
    if (event.type === 'pointerup') {
      if (box.value) selection.value = [...highlighted.value]
      else if (moving.value) onMove(moving.value)
    }
    start = undefined
    cancelDrag()
    dragging.value = false
  }
  return {
    transform,
    moving,
    box,
    highlighted,
    escape,
    guides,
    dragging,
    zoom,
    focus,
    restore,
    reset,
    contextMenu,
    down,
    move,
    up,
    wheel,
    clicked: (event: MouseEvent) => !held && !(moved && event.detail)
  }
}
