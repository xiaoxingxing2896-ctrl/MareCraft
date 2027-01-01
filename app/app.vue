<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>

<script setup lang="ts">
import { themeInitScript } from '#shared/theme'

const { resolvedTheme } = useSiteTheme()

useHead({
  title: 'MareCraft',
  titleTemplate: '%s · MareCraft',
  htmlAttrs: { 'theme-mode': resolvedTheme },
  meta: [{ name: 'color-scheme', content: 'light dark' }],
  script: [{ key: 'site-theme-init', innerHTML: themeInitScript, tagPosition: 'head', tagPriority: 'critical' }]
})
</script>
