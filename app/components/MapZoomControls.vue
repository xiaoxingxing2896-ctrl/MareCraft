<template>
  <div class="zoom-controls" :class="compact ? 'compact' : 'map-float'">
    <t-button v-bind="button" shape="square" title="放大" aria-label="放大" @click="emit('zoom', 1)">
      <template #icon><t-icon name="add" /></template>
    </t-button>
    <t-button v-bind="button" shape="square" title="缩小" aria-label="缩小" @click="emit('zoom', -1)">
      <template #icon><t-icon name="remove" /></template>
    </t-button>
    <t-button v-bind="button" @click="emit('reset')">复位</t-button>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ zoom: [step: 1 | -1]; reset: [] }>()
const button = computed(() =>
  props.compact ? ({ size: 'small', variant: 'outline' } as const) : ({ size: 'medium', variant: 'text' } as const)
)
</script>

<style scoped>
.zoom-controls {
  display: flex;
  align-items: center;
  pointer-events: auto;
}
.zoom-controls.map-float {
  z-index: 1;
  right: var(--map-inset);
  bottom: var(--map-bottom);
  padding: 5px;
  gap: 2px;
}
.compact {
  gap: 6px;
  margin-left: auto;
}
.compact .t-button {
  min-width: 30px;
  height: 30px;
}
</style>
