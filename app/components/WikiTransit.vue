<template>
  <section>
    <t-alert v-if="!data" theme="error"
      >线路数据加载失败。<t-button variant="text" @click="refresh()">重试</t-button></t-alert
    >
    <template v-else>
      <div class="map-status">
        <span
          >线路图 v{{ data.revision }} · {{ data.map.lines.length }} 条线路 ·
          {{ data.map.nodes.length }} 个站点及岔路口</span
        >
        <NuxtLink to="/transit">打开交通图 <t-icon name="arrow-right" /></NuxtLink>
      </div>
      <template v-if="mode === 'stations' || mode === 'lines'">
        <div class="filters">
          <t-input v-model="query" clearable placeholder="查找车站、编号或线路" aria-label="查找车站">
            <template #prefix><t-icon name="search" /></template>
          </t-input>
          <t-select v-model="line" :options="options" aria-label="筛选线路" />
        </div>
        <t-empty v-if="!filtered.length" description="没有符合条件的站点" />
        <template v-else-if="mode === 'lines'">
          <div v-for="item in grouped" :key="item.id" class="line">
            <h3><i :style="{ background: item.color }" />{{ item.name }} {{ item.sub }}</h3>
            <div class="links">
              <NuxtLink v-for="{ node } in item.stops" :key="node.id" :to="'/transit#station=' + node.id">{{
                node.name || node.code
              }}</NuxtLink>
            </div>
          </div>
        </template>
        <template v-else>
          <NuxtLink
            v-for="{ node, lines, title } in filtered"
            :key="node.id"
            class="stop"
            :to="'/transit#station=' + node.id"
          >
            <div>
              {{ title }}<small>{{ stationKinds[node.kind] }}</small>
            </div>
            <div class="badges">
              <t-tag v-for="l in lines" :key="l.id" size="small" :color="l.color">{{ l.name }}</t-tag>
            </div>
            <t-icon name="location" />
          </NuxtLink>
        </template>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import type { TransitPublication } from '#shared/transit'
import { buildDiagram, stationKinds } from '~/utils/transit-geometry'
import type { WikiArticle } from '#shared/wiki'
defineProps<{ mode: WikiArticle['widget'] }>()
const { data, refresh } = await useFetch<TransitPublication>('/api/transit')
const query = ref('')
const line = ref('')
const options = computed(() => [
  { value: '', label: '全部线路' },
  ...(data.value?.map.lines.map(l => ({ label: l.name, value: l.id })) || [])
])
const stops = computed(() => (data.value ? buildDiagram(data.value.map).stops : []))
const filtered = computed(() =>
  stops.value.filter(
    stop =>
      (!line.value || stop.lines.some(l => l.id === line.value)) &&
      [stop.title, stop.node.code, ...stop.lines.map(l => l.name + ' ' + l.sub)]
        .join(' ')
        .toLowerCase()
        .includes(query.value.trim().toLowerCase())
  )
)
const grouped = computed(() =>
  data.value?.map.lines
    .map(l => ({ ...l, stops: filtered.value.filter(stop => stop.lines.some(x => x.id === l.id)) }))
    .filter(l => (!line.value || line.value === l.id) && l.stops.length)
)
</script>
<style scoped>
.filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) min(38%, 158px);
  gap: 12px;
  margin-block: 24px;
}
.map-status,
.links,
.badges,
h3 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.map-status {
  justify-content: space-between;
  padding: 14px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-medium);
}
.links a,
.map-status a,
.stop:hover {
  color: var(--td-brand-color);
}
.links a:hover {
  text-decoration: underline;
}
h3 {
  font: var(--td-font-title-medium);
  margin: 0 0 10px;
}
i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}
.stop,
.line {
  padding-block: 16px;
  border-bottom: 1px solid var(--td-component-border);
  overflow-wrap: anywhere;
}
.stop {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.7fr) 20px;
  align-items: center;
  gap: 12px;
}
.badges {
  gap: 6px;
}
small {
  display: block;
  color: var(--td-text-color-secondary);
}
</style>
