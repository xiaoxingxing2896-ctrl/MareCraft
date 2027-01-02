<template>
  <section>
    <div class="filters">
      <t-input v-model="search" clearable placeholder="搜索名称、区域或产出" aria-label="搜索设施">
        <template #prefix><t-icon name="search" /></template>
      </t-input>
      <t-select v-model="state" :options="states" aria-label="筛选设施状态" />
    </div>
    <t-table :data="rows" row-key="name" :columns="columns" hover>
      <template #name="{ row }"
        ><NuxtLink v-if="row.path" :to="row.path">{{ row.name }}</NuxtLink
        ><span v-else>{{ row.name }}</span></template
      >
      <template #status="{ row }"
        ><t-tag
          variant="light"
          :theme="row.status === '已开放' ? 'success' : row.status === '建设中' ? 'warning' : 'default'"
          >{{ row.status }}</t-tag
        ></template
      >
      <template #coords="{ row }">{{ row.coords || '待补充' }}</template>
      <template #empty><t-empty size="small" description="当前条件下没有设施" /></template>
    </t-table>
    <p>共 {{ rows.length }} 处设施 · 坐标按 X / Y / Z 排列。开放情况请以游戏内标识为准。</p>
    <NuxtLink v-if="mapPath" :to="mapPath">查看设施分布图 <t-icon name="arrow-right" /></NuxtLink>
  </section>
</template>
<script setup lang="ts">
import { facilityStates, type WikiFacility } from '#shared/wiki'
const props = defineProps<{ facilities: WikiFacility[]; mapPath?: string }>()
const search = ref('')
const state = ref('全部状态')
const states = ['全部状态', ...facilityStates].map(value => ({ label: value, value }))
const rows = computed(() =>
  props.facilities.filter(
    item =>
      (state.value === '全部状态' || item.status === state.value) &&
      [item.name, item.area, item.use, item.coords].join(' ').includes(search.value.trim())
  )
)
const columns = [
  { colKey: 'name', title: '设施', width: 125 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'area', title: '区域', width: 125 },
  { colKey: 'coords', title: '入口坐标', width: 164 },
  { colKey: 'use', title: '用途', width: 150 }
]
</script>
<style scoped>
.filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 112px;
  gap: 8px;
  margin-bottom: 20px;
}
a {
  color: var(--td-brand-color);
}
a:hover {
  text-decoration: underline;
}
p {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
</style>
