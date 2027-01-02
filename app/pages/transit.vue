<template>
  <MapViewport class="transit-page">
    <TransitMap v-if="publication" :map="publication.map" fullscreen>
      <template #tools>
        <h1 :title="publication.map.meta.title">{{ publication.map.meta.title }}</h1>
        <t-popup trigger="click" placement="bottom-left" overlay-class-name="transit-legend">
          <t-button variant="text" theme="primary" aria-label="线路图例">
            <template #icon><t-icon name="layers" /></template>图例
          </t-button>
          <template #content>
            <div class="legend">
              <strong>共 {{ publication.map.lines.length }} 条线路</strong>
              <ul aria-label="线路图例">
                <li v-for="line in publication.map.lines" :key="line.id">
                  <i :style="{ background: line.color }" />{{ line.name }}{{ line.sub ? ' · ' + line.sub : '' }}
                </li>
              </ul>
              <t-divider />
              <p>Tab 切换站点，Enter 选中，Esc 关闭详情。</p>
              <p>原图绘制 @虹翼整理 / @SparkleRhythm</p>
              <p v-if="publication.updatedAt">更新于 {{ formatDateTime(publication.updatedAt) }}</p>
            </div>
          </template>
        </t-popup>
      </template>
    </TransitMap>
    <t-alert v-else theme="error">
      线路图暂时无法加载。<t-button variant="text" @click="refresh()">重试</t-button>
    </t-alert>
  </MapViewport>
</template>

<script setup lang="ts">
import type { TransitPublication } from '#shared/transit'

useSeoMeta({ title: '交通线路', description: 'MareCraft 服务器地狱交通示意图，查看下界交通线路、站点和换乘信息。' })
const { data: publication, refresh } = await useFetch<TransitPublication>('/api/transit')
</script>

<style scoped>
h1 {
  font: var(--td-font-title-medium);
  margin: 0 6px 0 0;
  min-width: 0;
  max-width: min(56vw, 560px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.legend {
  padding: 8px;
  width: min(340px, 85vw);
  max-height: 62dvh;
  overflow: auto;
  color: var(--td-text-color-primary);
}
.legend ul {
  display: grid;
  gap: 10px;
  list-style: none;
  padding: 0;
}
.legend li {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;
}
.legend i {
  width: 12px;
  height: 12px;
  flex: none;
  border-radius: 50%;
  border: 1px solid var(--td-component-border);
}
.legend p {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
.legend .t-divider {
  margin-block: 12px;
}
@media (max-width: 640px) {
  h1 {
    font: var(--td-font-title-small);
    max-width: calc(100vw - 132px);
  }
}
</style>
