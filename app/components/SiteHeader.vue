<template>
  <header class="site-header">
    <NuxtLink to="/" class="site-brand" aria-label="MareCraft 首页">
      <span class="site-brand__name">MareCraft</span>
    </NuxtLink>
    <div class="site-actions">
      <ThemeSwitcher />
    </div>
  </header>
</template>

<style scoped>
.site-header {
  position: fixed;
  inset: 0 0 auto;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: var(--site-header-height);
  padding: 0 var(--site-header-gutter);
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  border-bottom: 1px solid var(--td-component-border);
  backdrop-filter: blur(14px) saturate(1.1);
  -webkit-backdrop-filter: blur(14px) saturate(1.1);
}
.site-brand {
  display: inline-flex;
  align-items: center;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-decoration: none;
}
.site-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
