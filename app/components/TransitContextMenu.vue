<template>
  <Teleport to="body">
    <div
      ref="menu"
      class="transit-context"
      role="menu"
      :aria-label="stationId ? '站点操作' : '画布操作'"
      @contextmenu.prevent
      @keydown.esc.stop.prevent="close"
      @keydown.tab="close"
      @keydown.up.prevent="step(-1)"
      @keydown.down.prevent="step(1)"
    >
      <t-button
        v-for="item in items"
        :key="item.label"
        role="menuitem"
        variant="text"
        block
        :disabled="item.disabled"
        :theme="item.danger ? 'danger' : 'default'"
        @click="choose(item)"
      >
        <template #icon><t-icon :name="item.icon" /></template>
        {{ item.label }}
      </t-button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { Point } from '~/utils/transit-geometry'

const props = defineProps<{ x: number; y: number; point: Point; stationId?: string; canPaste: boolean }>()
const emit = defineEmits<{
  close: []
  add: [point: Point]
  paste: [point: Point]
  copy: [id: string]
  delete: [id: string]
}>()
type Item = { label: string; icon: string; run: () => void; disabled?: boolean; danger?: boolean }
const items = computed<Item[]>(() => {
  const { stationId, point } = props
  return stationId
    ? [
        { label: '复制', icon: 'copy', run: () => emit('copy', stationId) },
        { label: '删除', icon: 'delete', danger: true, run: () => emit('delete', stationId) }
      ]
    : [
        { label: '新建', icon: 'add', run: () => emit('add', point) },
        { label: '粘贴', icon: 'paste', disabled: !props.canPaste, run: () => emit('paste', point) }
      ]
})
const menu = useTemplateRef('menu')
function close() {
  emit('close')
}
function choose(item: Item) {
  if (item.disabled) return
  close()
  item.run()
}
function step(delta: number) {
  const buttons = [...menu.value!.querySelectorAll<HTMLButtonElement>('button:enabled')]
  const index = buttons.findIndex(button => button === document.activeElement)
  buttons[(index + delta + buttons.length) % buttons.length]?.focus({ preventScroll: true })
}
function outside(event: Event) {
  if (!menu.value?.contains(event.target as Node)) close()
}
const listeners = new AbortController()
onMounted(() => {
  const el = menu.value!
  const { x, y } = props
  const left = x + el.offsetWidth + 8 > innerWidth ? x - el.offsetWidth - 4 : x + 4
  const top = y + el.offsetHeight + 8 > innerHeight ? y - el.offsetHeight - 4 : y + 4
  el.style.left = Math.max(4, left) + 'px'
  el.style.top = Math.max(4, top) + 'px'
  step(1)
  const options = { capture: true, signal: listeners.signal }
  document.addEventListener('pointerdown', outside, options)
  document.addEventListener('wheel', outside, options)
  document.addEventListener('scroll', outside, options)
  window.addEventListener('resize', close, options)
})
onBeforeUnmount(() => listeners.abort())
</script>

<style scoped>
.transit-context {
  position: fixed;
  z-index: 1500;
  width: 144px;
  padding: 4px;
  border-radius: var(--td-radius-large);
  border: 1px solid var(--td-component-border);
  background: var(--td-bg-color-container);
}
.transit-context .t-button {
  justify-content: flex-start;
  height: var(--td-comp-size-l);
}
@media (pointer: coarse) {
  .transit-context .t-button {
    height: 44px;
  }
}
</style>
