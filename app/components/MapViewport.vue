<template>
  <section class="map-viewport"><slot /></section>
</template>

<script setup lang="ts">
useHead({ htmlAttrs: { class: 'map-view' } })
</script>

<style>
html.map-view,
html.map-view body {
  overflow: hidden;
  overscroll-behavior: none;
}
.map-viewport {
  --map-inset: clamp(10px, 1.5vw, 20px);
  --map-bottom: calc(var(--map-inset) + env(safe-area-inset-bottom));
  position: fixed;
  inset: var(--site-header-height) 0 0;
  background: var(--td-bg-color-page);
}
.map-viewport .map-float {
  position: absolute;
  background: color-mix(in srgb, var(--td-bg-color-container) 94%, transparent);
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  backdrop-filter: blur(12px);
}
.map-viewport .map-tools {
  top: var(--map-inset);
  left: var(--map-inset);
  max-width: calc(100% - 2 * var(--map-inset));
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 5px;
  pointer-events: auto;
}
.map-options .t-popup__content,
.transit-legend .t-popup__content {
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  box-shadow: none;
}
</style>
