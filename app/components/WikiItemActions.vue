<template>
  <div class="cms-list__actions">
    <t-button
      v-for="direction in directions"
      :key="direction.step"
      size="small"
      shape="square"
      variant="text"
      :title="direction.name + label"
      :aria-label="direction.name + label"
      :disabled="!items[index + direction.step]"
      @click="move(direction.step)"
    >
      <template #icon><t-icon :name="direction.icon" /></template>
    </t-button>
    <t-button size="small" theme="danger" variant="text" :disabled="disableDelete" @click="remove"
      >删除{{ label }}</t-button
    >
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  items: unknown[]
  index: number
  label: string
  message?: string
  disableDelete?: boolean
}>()
const emit = defineEmits<{ removed: [] }>()
const directions = [
  { step: -1, name: '上移', icon: 'arrow-up' },
  { step: 1, name: '下移', icon: 'arrow-down' }
]
function move(step: number) {
  const { items, index } = props
  const [item] = items.splice(index, 1)
  items.splice(index + step, 0, item)
}
async function remove() {
  if (await confirmAction('删除' + props.label, props.message || '确定删除该' + props.label + '？', '删除')) {
    props.items.splice(props.index, 1)
    emit('removed')
  }
}
</script>
