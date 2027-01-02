<template>
  <NuxtLoadingIndicator color="var(--td-brand-color)" error-color="var(--td-error-color)" :throttle="0" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ClientOnly><AccountDialog /></ClientOnly>
</template>

<script setup lang="ts">
import { themeInitScript } from '#shared/theme'

const { resolvedTheme } = useSiteTheme()
const htmlAttrs = { lang: 'zh-CN', 'theme-mode': resolvedTheme }

useHead({
  title: 'MareCraft',
  titleTemplate: '%s · MareCraft',
  htmlAttrs,
  meta: [{ name: 'color-scheme', content: 'light dark' }],
  script: [{ key: 'site-theme-init', innerHTML: themeInitScript, tagPosition: 'head', tagPriority: 'critical' }]
})
</script>
