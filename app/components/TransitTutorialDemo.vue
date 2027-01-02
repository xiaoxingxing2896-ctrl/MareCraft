<template>
  <svg class="demo" viewBox="0 0 400 218" aria-hidden="true">
    <g fill="none" stroke-width="7">
      <path d="M-5 70 H344 Q356 70 364 78 L405 119" stroke="#3483dc" />
      <path d="M134 -5 V100 Q134 111 126 119 L89 156 Q81 164 70 164 H-5" stroke="#20a88a" />
    </g>
    <g class="stops">
      <circle cx="322" cy="70" r="7" />
      <circle cx="78" cy="164" r="7" />
    </g>
    <g class="names">
      <text x="322" y="47">东站</text>
      <text x="78" y="193">南站</text>
    </g>
    <g
      v-for="(pair, index) in pairs"
      :key="index"
      :transform="`translate(${pair.x} ${pair.y})`"
      :opacity="pair.opacity"
    >
      <g
        v-if="pair.selected && (!box || box.y + box.height >= 70)"
        fill="none"
        stroke="var(--td-brand-color)"
        stroke-width="2"
      >
        <circle v-if="!box || box.x + box.width >= 50" cx="50" cy="70" r="12" />
        <rect v-if="!box || box.x + box.width >= 134" x="115" y="57" width="38" height="26" rx="13" />
      </g>
      <g class="stops">
        <circle cx="50" cy="70" r="7" />
        <rect x="120" y="62" width="28" height="16" rx="8" />
        <path v-if="!index" d="M129 70 H139" stroke="#3483dc" stroke-linecap="round" stroke-width="4" />
      </g>
      <g class="names">
        <text x="50" y="98">公园</text>
        <text x="103" y="53">广场</text>
      </g>
    </g>
    <rect v-if="box" v-bind="box" fill="var(--td-brand-color)" fill-opacity=".12" stroke="var(--td-brand-color)" />
    <g v-if="mode === 'align' || (mode === 'menu' && time >= 5.8)">
      <g v-if="dragging" stroke="var(--td-brand-color)" stroke-dasharray="5 4" stroke-width="1.6">
        <line v-for="(line, i) in station.guides" :key="i" v-bind="line" />
      </g>
      <g :transform="'translate(' + station.x + ' ' + station.y + ')'">
        <rect
          x="-19"
          y="-13"
          width="38"
          height="26"
          rx="13"
          fill="none"
          stroke="var(--td-brand-color)"
          stroke-width="2"
        />
        <rect class="stops" x="-14" y="-8" width="28" height="16" rx="8" />
        <text class="names" x="-20" y="32">广场</text>
      </g>
    </g>
    <g class="key" :class="{ pressed: dragging || rightClick || box || copying }">
      <rect x="14" y="12" width="60" height="28" rx="6" />
      <text x="44" y="31">{{ keyLabel }}</text>
    </g>
    <foreignObject v-if="menu" :x="menu.x" :y="menu.y" width="100" height="104">
      <div class="sample-menu">
        <div
          v-for="item in menu.items"
          :key="item.name"
          :class="{ highlight: item.name === menu.highlight, danger: item.name === '删除' }"
        >
          <t-icon :name="item.icon" />{{ item.name }}
        </div>
      </div>
    </foreignObject>
    <g :transform="'translate(' + cursor.x + ' ' + cursor.y + ')'">
      <circle v-if="rightClick || dragging || box || copying" r="17" fill="var(--td-brand-color)" opacity="0.18" />
      <path
        d="M0 0 3 24 9 18 14 28 20 25 14 15 23 14Z"
        fill="#172039"
        stroke="white"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </g>
    <rect y="215" height="3" :width="(400 * time) / duration" fill="var(--td-brand-color)" />
  </svg>
</template>

<script setup lang="ts">
import { alignStation, selectionRect } from '~/utils/transit-geometry'
import type { Station } from '#shared/transit'

const props = defineProps<{ mode: 'menu' | 'align' | 'select'; paused: boolean }>()
const emit = defineEmits<{ complete: [] }>()
const nodes: Station[] = [
  { id: 'park', x: 50, y: 70, kind: 'station' },
  { id: 'east', x: 322, y: 70, kind: 'station' },
  { id: 'south', x: 78, y: 164, kind: 'station' }
]
const stationItems = [
  { name: '复制', icon: 'copy' },
  { name: '删除', icon: 'delete' }
]
const canvasItems = [
  { name: '新建', icon: 'add' },
  { name: '粘贴', icon: 'paste' }
]

// Cursor positions in the preview's SVG coordinate system, in seconds.
type Frame = [time: number, x: number, y: number]
const examples: Record<typeof props.mode, { keyLabel: string; duration: number; still: number; frames: Frame[] }> = {
  align: {
    keyLabel: 'Shift',
    duration: 5.4,
    still: 3.6,
    frames: [
      [0, 292, 182],
      [0.8, 210, 124],
      [1.3, 210, 124],
      [2.4, 264, 160],
      [3.3, 322, 164],
      [4.4, 322, 164],
      [5.1, 368, 139]
    ]
  },
  menu: {
    keyLabel: '右键',
    duration: 6.8,
    still: 2.3,
    frames: [
      [0, 76, 121],
      [0.7, 134, 70],
      [1.4, 134, 70],
      [2, 216, 96],
      [2.9, 216, 96],
      [3.7, 210, 124],
      [4.4, 210, 124],
      [5, 292, 182]
    ]
  },
  select: {
    keyLabel: 'Ctrl',
    duration: 6.6,
    still: 2.3,
    frames: [
      [0, 100, 116],
      [0.6, 22, 44],
      [0.9, 22, 44],
      [2.1, 164, 110],
      [2.6, 164, 110],
      [3.1, 134, 70],
      [3.6, 134, 70],
      [5.1, 304, 152],
      [5.5, 304, 152],
      [6.3, 365, 157]
    ]
  }
}
// Each chapter mounts with its own clock. A paused preview shows the key action immediately.
const { keyLabel, duration, still, frames } = examples[props.mode]
const time = ref(props.paused ? still : 0)
const dragging = computed(() => props.mode === 'align' && time.value >= 1 && time.value < 4.3)
const rightClick = computed(
  () => props.mode === 'menu' && (Math.abs(time.value - 1) < 0.32 || Math.abs(time.value - 4) < 0.32)
)
const menu = computed(() => {
  const t = time.value
  if (props.mode !== 'menu') return
  if (t >= 1 && t < 2.8) return { x: 142, y: 76, items: stationItems, highlight: t > 1.8 ? '复制' : '' }
  if (t >= 4 && t < 5.8) return { x: 218, y: 132, items: canvasItems, highlight: t > 4.8 ? '粘贴' : '' }
})
const cursor = computed(() => {
  let [start, x, y] = frames[0]!
  for (const [end, toX, toY] of frames) {
    if (time.value < end) {
      const t = (time.value - start) / (end - start)
      const progress = t * t * (3 - 2 * t)
      return { x: x + (toX - x) * progress, y: y + (toY - y) * progress }
    }
    start = end
    x = toX
    y = toY
  }
  return { x, y }
})
const station = computed(() => {
  const origin = props.mode === 'align' && time.value >= 4.3 ? { x: 322, y: 164 } : { x: 210, y: 124 }
  return alignStation('copy', dragging.value ? cursor.value : origin, nodes, 8)
})
const box = computed(() => {
  if (props.mode === 'select' && time.value >= 0.8 && time.value < 2.5)
    return selectionRect({ x: 22, y: 44 }, cursor.value)
})
const copying = computed(() => props.mode === 'select' && time.value >= 3.4 && time.value < 5.4)
const pairs = computed(() => {
  const t = props.mode === 'select' ? time.value : 0
  const result = [{ x: 0, y: 0, opacity: 1, selected: t >= 0.8 && t < 5.4 }]
  if (t >= 3.6) {
    const point = copying.value ? cursor.value : { x: 304, y: 152 }
    result.push({ x: point.x - 134, y: point.y - 70, opacity: copying.value ? 0.7 : 1, selected: !copying.value })
  }
  return result
})
watch(
  () => props.paused,
  (paused, _, cleanup) => {
    if (paused) return
    let last = performance.now()
    let frame = requestAnimationFrame(tick)
    function tick(now: number) {
      time.value += Math.max(0, now - last) / 1000
      last = now
      if (time.value >= duration) emit('complete')
      else frame = requestAnimationFrame(tick)
    }
    cleanup(() => cancelAnimationFrame(frame))
  },
  { immediate: true }
)
</script>

<style scoped>
.demo {
  display: block;
  width: 100%;
  max-height: calc(100dvh - 168px);
  background-color: var(--td-bg-color-secondarycontainer);
  background-image: radial-gradient(var(--td-component-border) 1px, transparent 1px);
  background-size: 18px 18px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  user-select: none;
  pointer-events: none;
}
.stops {
  stroke: var(--td-text-color-primary);
  stroke-width: 3;
  fill: var(--td-bg-color-container);
}
.names,
.key text {
  fill: var(--td-text-color-primary);
  text-anchor: middle;
  font: 600 15px var(--td-font-family);
}
.key rect {
  fill: var(--td-bg-color-container);
  stroke: var(--td-component-border);
}
.pressed rect {
  fill: var(--td-brand-color);
  stroke: var(--td-brand-color);
}
.pressed text {
  fill: var(--td-text-color-anti);
}
.sample-menu {
  padding: 4px;
  border: 1px solid var(--td-component-border);
  border-radius: 8px;
  background: var(--td-bg-color-container);
  color: var(--td-text-color-primary);
  font-size: 16px;
}
.sample-menu > div {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 30px;
  padding-inline: 12px;
  border-radius: 4px;
}
.highlight {
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.danger {
  color: var(--td-error-color);
}
</style>
