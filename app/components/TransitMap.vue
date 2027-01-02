<template>
  <div class="diagram" :class="{ fullscreen, 'has-details': fullscreen && selected }" @keydown.esc="close">
    <div class="stage">
      <div class="toolbar">
        <div class="map-tools map-float"><slot name="tools" /></div>
        <MapZoomControls :compact="!fullscreen" @zoom="zoom(1.3 ** $event)" @reset="resetMap" />
      </div>
      <div class="diagram-canvas">
        <svg
          ref="svg"
          xmlns="http://www.w3.org/2000/svg"
          :viewBox="map.meta.viewBox.join(' ')"
          role="group"
          :aria-keyshortcuts="editable ? 'Delete' : undefined"
          :tabindex="editable ? -1 : undefined"
          :aria-label="map.meta.title"
          :class="{ dragging, editable, selecting: box }"
          font-family="PingFang SC,Microsoft YaHei,Hiragino Sans GB,Noto Sans SC,system-ui,sans-serif"
          @wheel.prevent="wheel"
          @dblclick.prevent="resetMap"
          @pointerdown="down($event, editable ? stationFrom($event) : undefined)"
          @contextmenu="contextMenu"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
          @lostpointercapture="up"
          @click="selectAt"
          @pointerleave="hot = ''"
        >
          <rect :x="frame[0]" :y="frame[1]" :width="frame[2]" :height="frame[3]" fill="var(--map-bg)" />
          <g ref="viewport" class="viewport" stroke-linejoin="round" stroke-linecap="round">
            <path
              v-for="({ line, d }, i) in diagram.routes"
              :key="i"
              class="route"
              :class="{ dim: dim(line) }"
              :d="d"
              :stroke="line.color"
              :stroke-width="line.width"
              fill="none"
            >
              <title>{{ line.name }} {{ line.sub }}</title>
            </path>
            <g
              v-for="({ line, d, dashed }, i) in diagram.links"
              :key="'link' + i"
              fill="none"
              class="route"
              :class="{ dim: dim(line) }"
            >
              <path v-if="dashed" :d="d" stroke="var(--map-code)" stroke-width="1.5" stroke-dasharray="2 2.4" />
              <template v-else>
                <path :d="d" :stroke="line.color" stroke-width="3.4" />
                <path :d="d" stroke="var(--map-bg)" stroke-width="1.4" />
              </template>
            </g>
            <g v-if="guides.length" class="alignment-guides" pointer-events="none" aria-hidden="true">
              <line
                v-for="(guide, index) in guides"
                :key="index"
                v-bind="guide"
                vector-effect="non-scaling-stroke"
                stroke="var(--map-accent)"
                stroke-width="1.5"
                stroke-dasharray="5 4"
              />
            </g>
            <g
              v-for="line in map.lines"
              :key="line.id"
              :transform="'translate(' + line.badge.join(' ') + ')'"
              class="route"
              :class="{ dim: dim(line) }"
            >
              <rect width="15" height="15" rx="2.5" :fill="line.color" />
              <text x="7.5" y="11" text-anchor="middle" font-size="10" font-weight="700" fill="white">
                {{ line.no || line.name.match(/\d+/)?.[0] || '·' }}
              </text>
              <text x="19" y="7.4" font-size="8" fill="var(--map-ink)" font-weight="700">
                {{ line.name.replace(/^\d+号线/, '号线') }}
              </text>
              <text x="19" y="15.4" font-size="5.4" fill="var(--map-muted)">{{ line.sub }}</text>
            </g>
            <g
              v-for="{ node, lines, label, title, capsule } in diagram.stops"
              :key="node.id"
              class="station"
              :data-id="node.id"
              :data-kind="node.kind"
              :class="{
                dim: active && active.node.id !== node.id && !lines.some(line => active?.lines.includes(line)),
                'copy-preview': node.id.startsWith('preview:'),
                hot: hot === node.id
              }"
              :transform="'translate(' + node.x + ' ' + node.y + ')'"
              role="button"
              tabindex="0"
              :aria-label="title"
              :aria-pressed="highlighted.has(node.id)"
              @pointerenter="hover($event, node.id)"
              @pointerleave="hot = ''"
              @focus="hot = node.id"
              @blur="hot = ''"
              @keydown.enter.prevent="choose(node.id)"
              @keydown.space.prevent="choose(node.id)"
            >
              <title>{{ title }}</title>
              <g class="marker" fill="var(--map-bg)" stroke="var(--map-ring)">
                <g
                  :class="highlighted.has(node.id) ? 'guide' : 'focus'"
                  fill="none"
                  stroke="var(--map-accent)"
                  stroke-width="1.5"
                  pointer-events="none"
                >
                  <rect v-if="capsule" v-bind="capsule.outline" />
                  <circle v-else r="8.2" :stroke-dasharray="node.kind === 'wip' ? '2.5 2.2' : undefined" />
                </g>
                <template v-if="capsule">
                  <rect v-bind="capsule.marker" :stroke-width="node.kind === 'junction' ? 1.7 : 1.9" />
                  <path v-if="node.kind === 'junction'" d="M-2.6,-3.4 V3.4 M2.6,-3.4 V3.4" stroke-width="1.5" />
                  <rect
                    v-else
                    x="-6"
                    y="-1.5"
                    width="12"
                    height="3"
                    rx="1.5"
                    stroke="none"
                    :fill="lines[0]?.color || 'var(--map-ring)'"
                  />
                </template>
                <circle
                  v-else-if="node.kind === 'wip'"
                  r="5.4"
                  stroke="var(--map-code)"
                  stroke-dasharray="2 1.8"
                  stroke-width="1.5"
                />
                <circle v-else r="5.4" stroke-width="2" />
                <circle r="12" fill="transparent" stroke="none" />
              </g>
              <text
                v-if="node.kind === 'junction'"
                :x="label.x"
                :y="label.y"
                :text-anchor="label.anchor"
                :font-size="label.zh"
                font-weight="600"
                fill="var(--map-code)"
              >
                {{ node.code || node.name }}
              </text>
              <g v-else :text-anchor="label.anchor">
                <text :x="label.x" :y="label.y" :font-size="label.zh" font-weight="700" fill="var(--map-ink)">
                  {{ node.name || node.code }}
                </text>
                <text v-if="node.nameEn" :x="label.x" :y="label.enY" :font-size="label.en" fill="var(--map-muted)">
                  {{ node.nameEn }}
                </text>
              </g>
            </g>
            <rect
              v-if="box"
              class="selection-box"
              v-bind="box"
              fill="var(--map-accent)"
              fill-opacity="0.12"
              stroke="var(--map-accent)"
              vector-effect="non-scaling-stroke"
              pointer-events="none"
              aria-hidden="true"
            />
          </g>
        </svg>
      </div>
      <div v-if="!editable && !selected" class="hint map-float">
        点击站点看详情<span class="wide-hint"> · 滚轮或双指缩放 · 拖动平移 · 双击复位</span>
      </div>
    </div>
    <Transition v-if="!editable" name="station-panel">
      <aside
        v-if="selected && stop"
        ref="panel"
        class="details map-float"
        tabindex="-1"
        aria-label="站点详情"
        aria-live="polite"
      >
        <header class="detail-title">
          <div>
            <h2>{{ stop.name || stop.code }}</h2>
            <div v-if="stop.nameEn" class="muted">{{ stop.nameEn }}</div>
          </div>
          <t-button variant="text" size="small" shape="square" aria-label="关闭站点详情" @click="close">
            <template #icon><t-icon name="close" /></template>
          </t-button>
        </header>
        <div :key="stop.id" class="detail-body">
          <div v-if="selected.lines.length" class="chips">
            <t-tag v-for="line in selected.lines" :key="line.id" shape="round" :color="line.color">{{
              line.name
            }}</t-tag>
          </div>
          <p v-if="stop.desc">{{ stop.desc }}</p>
          <dl>
            <template v-if="stop.code && stop.name"
              ><dt>编号</dt>
              <dd>{{ stop.code }}</dd></template
            >
            <dt>类型</dt>
            <dd>{{ stationKinds[stop.kind] }}</dd>
            <dt>坐标</dt>
            <dd>{{ stop.x }}, {{ stop.y }}</dd>
            <template v-if="stop.tags?.length">
              <dt>标签</dt>
              <dd class="tags">
                <t-tag v-for="tag in stop.tags" :key="tag" size="small" variant="outline">{{ tag }}</t-tag>
              </dd>
            </template>
          </dl>
          <template v-if="neighbors.length">
            <t-divider />
            <h3>相邻交通点</h3>
            <t-button
              v-for="item in neighbors"
              :key="item.id"
              class="neighbor"
              block
              variant="text"
              @click="choose(item.id)"
            >
              <span>{{ item.name || item.code }}</span>
              <template #suffix><t-icon name="chevron-right" /></template>
            </t-button>
          </template>
        </div>
        <footer class="detail-tools">
          <t-button block variant="outline" @click="copyLink">
            <template #icon><t-icon :name="copied ? 'check' : 'link'" /></template
            >{{ copied ? '已复制' : '复制定位链接' }}
          </t-button>
        </footer>
      </aside>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { TransitLine, TransitMapData } from '#shared/transit'
import { buildDiagram, stationKinds, type Point, type StationDrag } from '~/utils/transit-geometry'

const props = defineProps<{
  map: TransitMapData
  editable?: boolean
  fullscreen?: boolean
}>()
const emit = defineEmits<{
  move: [drag: StationDrag]
  context: [event: MouseEvent, point: Point, stationId?: string]
}>()
const selection = defineModel<string[]>('selection', { default: () => [] })
const selectedId = computed(() => (selection.value.length === 1 ? selection.value[0]! : ''))
const hot = ref('')
const copied = ref(false)
const svg = useTemplateRef('svg')
const viewport = useTemplateRef('viewport')
const panel = useTemplateRef('panel')
const frame = computed(() => props.map.meta.viewBox)
const {
  moving,
  box,
  highlighted,
  escape,
  guides,
  dragging,
  transform,
  down,
  move,
  up,
  zoom,
  wheel,
  clicked,
  focus,
  restore,
  reset,
  contextMenu
} = useTransitViewport(
  svg,
  () => props.map,
  selection,
  drag => emit('move', drag),
  props.editable ? (event, point) => emit('context', event, point, stationFrom(event)?.id) : undefined
)
// Animate only the outer group. Station and line edits keep their own reactive bindings.
watchEffect(() => viewport.value?.setAttribute('transform', transform.value))
const diagram = computed(() => buildDiagram(props.map, moving.value))
const selected = computed(() => diagram.value.stops.find(item => item.node.id === selectedId.value))
const stop = computed(() => selected.value?.node)
const active = computed(() => {
  if (box.value || selection.value.length > 1) return
  return selected.value || diagram.value.stops.find(item => item.node.id === hot.value)
})
const neighbors = computed(() => {
  const current = selectedId.value
  const ids = new Set<string>()
  function collect(via: (string | number[])[]) {
    let previous: string | undefined
    for (const id of via) {
      if (typeof id !== 'string') continue
      if (previous === current) ids.add(id)
      if (id === current && previous) ids.add(previous)
      previous = id
    }
  }
  for (const route of props.map.routes) collect(route.via)
  for (const link of props.map.links) collect([link.from, link.to])
  return props.map.nodes.filter(node => node.id !== current && ids.has(node.id))
})
const dim = (line: TransitLine) => active.value && !active.value.lines.includes(line)

function stationFrom(event: MouseEvent) {
  const id = (event.target as Element).closest('[data-id]')?.getAttribute('data-id')
  return props.map.nodes.find(node => node.id === id)
}
function hover(event: PointerEvent, id: string) {
  if (event.pointerType !== 'touch' && !dragging.value) hot.value = id
}
function centerStation(animate = true) {
  if (!panel.value || !stop.value || !svg.value) return
  // offsetLeft ignores the panel's slide-in transform and gives its final edge.
  focus(stop.value, svg.value.clientWidth - panel.value.offsetLeft, animate)
}
async function choose(id: string) {
  selection.value = [id]
  hot.value = ''
  if (!props.fullscreen) return
  await nextTick()
  if (!panel.value) return
  panel.value.scrollTop = 0
  if (!svg.value?.contains(document.activeElement)) panel.value.focus({ preventScroll: true })
  centerStation()
}
function close() {
  if (escape()) return
  if (panel.value?.contains(document.activeElement)) {
    svg.value?.querySelector<SVGGElement>('.station[aria-pressed="true"]')?.focus({ preventScroll: true })
  }
  selection.value = []
  hot.value = ''
  restore()
}
function resetMap() {
  if (props.fullscreen) {
    selection.value = []
    hot.value = ''
  }
  reset()
}
function selectAt(event: MouseEvent) {
  if (!clicked(event)) return
  const node = stationFrom(event)
  if (node && props.editable && (event.ctrlKey || event.metaKey)) {
    selection.value = highlighted.value.has(node.id)
      ? selection.value.filter(id => id !== node.id)
      : [...selection.value, node.id]
  } else if (node) choose(node.id)
  else close()
}
let timer: ReturnType<typeof setTimeout>
watch(selectedId, () => {
  copied.value = false
})

async function copyLink() {
  const url = new URL('/transit/', location.origin)
  url.hash = 'station=' + encodeURIComponent(selectedId.value)
  try {
    await navigator.clipboard.writeText(url.href)
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    window.prompt('复制定位链接', url.href)
  }
}
function locate() {
  if (props.editable) return
  const id = new URLSearchParams(location.hash.slice(1)).get('station')
  const station = props.map.nodes.find(n => n.id === id)
  if (station) choose(station.id)
}
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!props.fullscreen || !svg.value) return
  // The initial notification would interrupt the animation for a shared station link.
  let initialized = false
  observer = new ResizeObserver(() => {
    if (initialized) centerStation(false)
    initialized = true
  })
  observer.observe(svg.value)
  locate()
  window.addEventListener('hashchange', locate)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(timer)
  window.removeEventListener('hashchange', locate)
})
defineExpose({ svg, reset })
</script>

<style scoped>
.diagram {
  --map-bg: var(--paper);
  --map-ink: #1f2328;
  --map-muted: #6b7280;
  --map-border: var(--td-component-border);
  --map-code: #8a8f98;
  --map-ring: #2b2b2b;
  --map-accent: var(--td-brand-color);
  --map-panel: var(--td-bg-color-container);
  display: flex;
  width: 100%;
  min-width: 0;
  border: 1px solid var(--map-border);
  background: var(--map-bg);
  color: var(--map-ink);
  border-radius: 14px;
  overflow: hidden;
  font-family: 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
}
html[theme-mode='dark'] .diagram {
  --map-bg: var(--td-bg-color-container);
  --map-ink: #e8eaed;
  --map-muted: #98a2b3;
  --map-code: #9099a9;
  --map-ring: #d7dbe0;
}
.stage {
  min-width: 0;
  position: relative;
  flex: 1;
}
.toolbar {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
  padding: 12px 14px 4px;
}
.diagram:not(.fullscreen) .map-tools {
  display: contents;
}
.diagram-canvas {
  padding: 2px 6px 6px;
}
.diagram-canvas svg {
  width: 100%;
  display: block;
  touch-action: none;
  user-select: none;
  cursor: grab;
}
.station {
  cursor: pointer;
  outline: 0;
}
.station,
.route {
  transition: opacity 0.18s ease;
}
.dim {
  opacity: 0.28;
}
.station.dim {
  opacity: 0.45;
}
.station.copy-preview {
  opacity: 0.7;
  pointer-events: none;
}
.marker {
  transition: transform 0.12s;
}
.hot[aria-pressed='false'] .marker {
  transform: scale(1.28);
}
.focus {
  opacity: 0;
  stroke-dasharray: 3 2.4;
}
.station:focus-visible .focus {
  opacity: 1;
}
.dragging,
.dragging .station {
  cursor: grabbing;
}
.editable {
  outline: none;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
}
.editable.selecting,
.editable.selecting .station {
  cursor: crosshair;
}
.hint {
  color: var(--map-muted);
  font-size: 11px;
  padding: 3px 12px 10px;
  border-radius: 7px;
  opacity: 0.9;
}
.details {
  display: flex;
  flex-direction: column;
  min-height: 0;
  color: var(--td-text-color-primary);
  font: var(--td-font-body-medium);
  overflow-wrap: anywhere;
}
.detail-title,
.chips,
.tags {
  display: flex;
  align-items: center;
  gap: 6px;
}
.detail-title {
  align-items: flex-start;
  justify-content: space-between;
  padding: var(--panel-pad);
  border-bottom: 1px solid var(--map-border);
}
.detail-title > div {
  min-width: 0;
  max-height: 22dvh;
  overflow: auto;
}
.detail-title .t-button {
  flex: none;
}
.detail-title h2 {
  font: var(--td-font-title-large);
  font-weight: 600;
  margin: 0;
}
.muted,
dt {
  color: var(--td-text-color-secondary);
}
.muted {
  margin-top: 2px;
}
.detail-body {
  flex: 1;
  padding: var(--panel-pad);
  overflow: auto;
  overscroll-behavior: contain;
}
.chips,
.tags {
  flex-wrap: wrap;
}
.chips :deep(.t-tag),
.tags :deep(.t-tag) {
  height: auto;
  min-height: 22px;
  max-width: 100%;
  white-space: normal;
}
.detail-body p {
  line-height: 1.8;
  white-space: pre-wrap;
  margin: 16px 0;
}
dl {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 12px;
  margin: 18px 0 0;
}
dd {
  margin: 0;
}
.detail-body h3 {
  font: var(--td-font-title-small);
  margin: 0 0 8px;
}
.neighbor {
  width: calc(100% + 16px);
  margin-inline: -8px;
  gap: 4px;
  justify-content: space-between;
  padding-inline: 8px;
}
.neighbor :deep(.t-button__text) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.detail-tools {
  padding: var(--panel-pad);
  border-top: 1px solid var(--map-border);
}
@media (max-width: 820px) {
  .diagram {
    flex-direction: column;
  }
}
@media (max-width: 600px) {
  .hint {
    padding: 0 10px 6px;
  }
}
.fullscreen {
  --panel-width: min(clamp(292px, 27vw, 360px), 48%);
  --panel-pad: clamp(12px, 1.5vw, 22px);
  --panel-space: 0px;
  position: relative;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.fullscreen .stage {
  min-height: 0;
}
.fullscreen .diagram-canvas {
  position: absolute;
  inset: 0;
  padding: 0;
}
.fullscreen .diagram-canvas svg {
  height: 100%;
}
.fullscreen .toolbar {
  position: absolute;
  inset: 0;
  padding: 0;
  z-index: 1;
  pointer-events: none;
}
.fullscreen .map-tools {
  padding-left: 14px;
}
.fullscreen .hint {
  pointer-events: none;
  left: var(--map-inset);
  bottom: var(--map-bottom);
  padding: 6px 10px;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.fullscreen.has-details {
  --panel-space: calc(var(--panel-width) + var(--map-inset));
}
.fullscreen.has-details .map-tools {
  max-width: calc(100% - var(--panel-space) - 2 * var(--map-inset));
}
.fullscreen .toolbar .zoom-controls {
  right: calc(var(--map-inset) + var(--panel-space));
  transition: right 300ms cubic-bezier(0.22, 0.78, 0.24, 1);
}
.fullscreen .details {
  z-index: 2;
  top: var(--map-inset);
  bottom: var(--map-bottom);
  right: var(--map-inset);
  width: var(--panel-width);
  overflow: hidden;
}
.station-panel-enter-active,
.station-panel-leave-active {
  transition: transform 300ms cubic-bezier(0.22, 0.78, 0.24, 1);
}
.station-panel-enter-from,
.station-panel-leave-to {
  transform: translateX(calc(100% + var(--map-inset)));
}
.station-panel-leave-active {
  pointer-events: none;
}
@media (max-width: 640px) {
  .fullscreen .wide-hint {
    display: none;
  }
  .fullscreen.has-details .map-tools {
    padding-left: 5px;
  }
  .fullscreen.has-details .map-tools :deep(h1) {
    display: none;
  }
  .detail-tools .t-button {
    padding-inline: 6px;
  }
  .detail-title h2 {
    font: var(--td-font-title-medium);
    font-weight: 600;
  }
  .details {
    font-size: 13px;
  }
  .muted {
    font: var(--td-font-body-small);
  }
  dl {
    gap: 8px;
    grid-template-columns: 32px minmax(0, 1fr);
  }
  .detail-body .t-divider {
    margin-block: 16px;
  }
}
@media (max-width: 360px) {
  .fullscreen {
    --panel-pad: 9px;
  }
  .fullscreen.has-details .zoom-controls {
    padding: 2px;
    gap: 0;
  }
}
@media (max-height: 460px) {
  .fullscreen .hint {
    display: none;
  }
  .fullscreen .details {
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .detail-title {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--map-panel);
  }
  .detail-body {
    overflow: visible;
    flex: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  .station,
  .route,
  .marker,
  .fullscreen .toolbar .zoom-controls,
  .station-panel-enter-active,
  .station-panel-leave-active {
    transition: none;
  }
}
</style>
