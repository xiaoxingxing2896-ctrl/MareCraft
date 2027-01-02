<template>
  <t-select
    v-if="typeof point === 'string'"
    v-model="point"
    filterable
    :options="options"
    :aria-label="label"
    @change="emit('commit')"
  />
  <div v-else class="coordinates">
    <t-input-number v-model="point[0]" theme="normal" :aria-label="label + ' X'" @blur="emit('commit')" />
    <t-input-number v-model="point[1]" theme="normal" :aria-label="label + ' Y'" @blur="emit('commit')" />
  </div>
</template>

<script setup lang="ts">
defineProps<{ label: string; options: { label: string; value: string }[] }>()
const point = defineModel<string | [number, number]>({ required: true })
const emit = defineEmits<{ commit: [] }>()
</script>

<style scoped>
.coordinates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}
.coordinates :deep(.t-input-number) {
  width: 100%;
}
</style>
