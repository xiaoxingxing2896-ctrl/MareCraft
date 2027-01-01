<template>
  <div class="theme-switcher">
    <t-dropdown :options="options" trigger="click" placement="bottom-right" @click="selectTheme">
      <t-button variant="text" shape="square" size="small" :aria-label="title" :title="title" aria-haspopup="menu">
        <template #icon><t-icon :name="icon" /></template>
      </t-button>
    </t-dropdown>
  </div>
</template>

<script setup lang="ts">
import { normalizeThemePreference } from '#shared/theme'

const { preference, setPreference } = useSiteTheme()
const options = computed(() => [
  { value: 'light', content: '浅色模式', active: preference.value === 'light' },
  { value: 'dark', content: '深色模式', active: preference.value === 'dark' },
  { value: 'system', content: '跟随系统', active: preference.value === 'system' }
])
const title = computed(() => '外观模式：' + options.value.find(option => option.active)!.content)
const icon = computed(() => ({ light: 'mode-light', dark: 'mode-dark', system: 'desktop' })[preference.value])
function selectTheme(option: { value?: unknown }) {
  setPreference(normalizeThemePreference(option.value))
}
</script>

<style scoped>
.theme-switcher {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
</style>
