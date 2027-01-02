<template>
  <t-empty v-if="!points.length" description="暂无分布图标记" />
  <nav v-else class="facility-map" aria-label="设施分布示意图">
    <svg viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M100 60V210 M500 60V210 M100 150H500 M300 60V210"
        stroke="currentColor"
        stroke-width="2"
        fill="none"
        stroke-dasharray="5 6"
      />
      <circle cx="300" cy="150" r="7" fill="currentColor" />
    </svg>
    <NuxtLink v-for="(item, i) in points" :key="i" :to="item.path">
      <span>{{ String(i + 1).padStart(2, '0') }}</span>
      <strong>{{ item.label }}</strong>
    </NuxtLink>
  </nav>
</template>
<script setup lang="ts">
import type { WikiContent } from '#shared/wiki'
defineProps<{ points: WikiContent['points'] }>()
</script>
<style scoped>
.facility-map {
  --grid: color-mix(in srgb, var(--td-component-border) 55%, transparent);
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: minmax(100px, 1fr);
  row-gap: 14px;
  padding-block: 14px;
  place-items: center;
  min-height: 270px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  background:
    radial-gradient(var(--grid) 1px, transparent 1.3px) 0 0 / 15px 15px,
    var(--td-bg-color-container);
}
svg {
  position: absolute;
  width: 100%;
  height: 100%;
  color: var(--td-brand-color-5);
}
.facility-map a {
  position: relative;
  display: grid;
  place-items: center;
  gap: 6px;
  font-size: 14px;
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
}
.facility-map span {
  display: grid;
  place-items: center;
  border-radius: 50%;
  width: 36px;
  height: 36px;
  background: var(--td-brand-color);
  color: white;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.facility-map strong {
  padding: 1px 7px;
  background: var(--td-bg-color-container);
  font-weight: 500;
  border-radius: var(--td-radius-small);
}
.facility-map a:hover {
  color: var(--td-brand-color);
}
.facility-map a:hover span {
  background: var(--td-brand-color-hover);
}
</style>
