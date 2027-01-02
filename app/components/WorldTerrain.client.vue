<template>
  <div
    ref="host"
    class="terrain"
    role="region"
    aria-label="世界地图"
    @wheel.prevent="wheel"
    @pointerdown.capture="interrupt"
    @keydown="keydown"
  />
</template>

<script setup lang="ts">
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { categoryFor, tileSize, type Coords, type MapTile, type WorldMarker } from '#shared/world'

const props = defineProps<{ tiles: MapTile[]; markers: WorldMarker[]; initial: Coords }>()
const emit = defineEmits<{
  point: [p: Coords]
  select: [marker: WorldMarker]
  hover: [p: Coords]
  status: [status: string]
}>()
const host = useTemplateRef('host')
let map: L.Map
let observer: ResizeObserver
const markers = L.layerGroup()
const active = new Map<string, L.ImageOverlay>()
const loading = new Set<string>()
const errors = new Set<string>()
let queue: MapTile[] = []
const location = (point: Coords): L.LatLngTuple => [-point.z, point.x]
const coordinates = (point: L.LatLng) => ({ x: Math.round(point.lng), z: Math.round(-point.lat) })
function bounds(tile: MapTile) {
  return L.latLngBounds(location(tile), [-tile.z - tileSize, tile.x + tileSize])
}

function load() {
  while (loading.size < 3 && queue.length) {
    const tile = queue.shift()!
    const layer = L.imageOverlay(tile.url, bounds(tile))
    active.set(tile.url, layer)
    loading.add(tile.url)
    const finish = (failed: boolean) => {
      if (active.get(tile.url) !== layer) return
      if (failed) {
        errors.add(tile.url)
        layer.remove()
      }
      loading.delete(tile.url)
      load()
    }
    layer.once('load', () => finish(false)).once('error', () => finish(true))
    layer.addTo(map)
  }
  const status = loading.size ? '加载地形中…' : errors.size ? '部分瓦片加载失败' : active.size ? '' : '此处暂无瓦片'
  emit('status', status)
}
function drop(url: string, layer: L.ImageOverlay) {
  layer.remove().off()
  if (loading.has(url)) layer.getElement()?.removeAttribute('src')
  active.delete(url)
  errors.delete(url)
  loading.delete(url)
}
function updateTiles() {
  if (!map) return
  const view = map.getBounds().pad(0.12)
  const visible = props.tiles.filter(t => view.intersects(bounds(t)))
  const needed = new Set(visible.map(t => t.url))
  active.forEach((layer, url) => {
    if (!needed.has(url) || errors.has(url)) drop(url, layer)
  })
  const center = coordinates(map.getCenter())
  const distance = (tile: MapTile) => Math.hypot(tile.x + tileSize / 2 - center.x, tile.z + tileSize / 2 - center.z)
  queue = visible.filter(tile => !active.has(tile.url)).sort((a, b) => distance(a) - distance(b))
  load()
}
function drawMarkers() {
  markers.clearLayers()
  for (const marker of props.markers) {
    const category = categoryFor(marker.category)
    const pin = document.createElement('span')
    pin.textContent = marker.icon || category.icon
    pin.style.borderColor = category.color
    L.marker(location(marker), {
      title: marker.title,
      alt: marker.title,
      riseOnHover: true,
      icon: L.divIcon({ className: 'world-pin', html: pin, iconSize: [34, 34], iconAnchor: [17, 34] })
    })
      .on('click', () => emit('select', marker))
      .addTo(markers)
  }
}
// CRS.Simple doubles the number of pixels per block at each zoom level.
// Use the screen center as the origin, so centering a point has no rounding drift.
const minZoom = -3
const maxZoom = 3
const motion = useMapZoom(
  () => {
    const center = map.getCenter()
    const scale = 2 ** map.getZoom()
    return { x: -center.lng * scale, y: center.lat * scale, scale }
  },
  ({ x, y, scale }) => {
    map.setView([y / scale, -x / scale], Math.log2(scale), { animate: false })
  },
  2 ** minZoom,
  2 ** maxZoom
)

function interrupt() {
  if (!motion.active) return
  motion.cancel()
  updateTiles()
}
function wheel(event: WheelEvent) {
  if (!map || event.buttons) return
  const offset = map.mouseEventToContainerPoint(event).subtract(map.getSize().divideBy(2))
  motion.wheel(event, offset)
}
function jump(point: Coords, level = 1, animate = true) {
  if (!map) return
  const scale = 2 ** level
  motion.moveTo({ x: -point.x * scale, y: -point.z * scale, scale }, animate)
  emit('hover', point)
}
function zoom(step: number) {
  if (map) motion.zoomBy(2 ** step, { x: 0, y: 0 })
}
function keydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key.startsWith('Arrow')) interrupt()
  const step = event.key === '+' || event.key === '=' ? 1 : event.key === '-' || event.key === '_' ? -1 : 0
  if (!step) return
  event.preventDefault()
  event.stopPropagation()
  zoom(step)
}

onMounted(async () => {
  // Nuxt replaces the client-only placeholder on the first hydration update.
  await nextTick()
  if (!host.value) return
  map = L.map(host.value, {
    crs: L.CRS.Simple,
    minZoom,
    maxZoom,
    zoomSnap: 0,
    scrollWheelZoom: false,
    bounceAtZoomLimits: false,
    zoomControl: false,
    attributionControl: false,
    doubleClickZoom: false,
    zoomAnimation: false,
    preferCanvas: true
  }).setView(location(props.initial), 0)
  markers.addTo(map)
  map.on('moveend', () => {
    // Each intermediate Leaflet setView fires moveend. Only fetch the settled viewport.
    if (motion.active) return
    emit('hover', coordinates(map.getCenter()))
    updateTiles()
  })
  map.on('mousemove', e => emit('hover', coordinates(e.latlng)))
  map.on('click', e => emit('point', coordinates(e.latlng)))
  observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
  observer.observe(host.value)
  drawMarkers()
  updateTiles()
})
watch(() => props.tiles, updateTiles)
watch(() => props.markers, drawMarkers)
onBeforeUnmount(() => {
  observer?.disconnect()
  active.forEach((layer, url) => drop(url, layer))
  map?.remove()
})
defineExpose({ zoom, jump })
</script>
<style scoped>
.terrain {
  position: absolute;
  inset: 0;
  z-index: 0;
  cursor: crosshair;
  background-color: var(--td-bg-color-page);
  background-image:
    linear-gradient(var(--td-component-border) 1px, transparent 1px),
    linear-gradient(90deg, var(--td-component-border) 1px, transparent 1px);
  background-size: 48px 48px;
}
.terrain :deep(.leaflet-image-layer) {
  image-rendering: pixelated;
}
.terrain :deep(.world-pin span) {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: 50% 50% 50% 3px;
  background: var(--td-bg-color-container);
  border: 2px solid;
  font: 16px/1 var(--td-font-family);
  white-space: nowrap;
}
.terrain :deep(.world-pin:hover span) {
  transform: scale(1.14);
}
</style>
