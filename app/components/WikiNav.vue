<template>
  <nav aria-label="Wiki 目录" class="wiki-nav">
    <t-input v-model="query" clearable placeholder="搜索文章或指令" aria-label="搜索 Wiki">
      <template #prefix><t-icon name="search" /></template>
    </t-input>
    <t-menu width="100%" style="height: auto" :theme="menuTheme" :value="current" v-model:expanded="expanded">
      <t-menu-item value="/wiki" class="wiki-index">
        <template #icon><t-icon name="root-list" /></template>
        <NuxtLink class="t-menu__item-link" to="/wiki" @click="emit('navigate')">目录首页</NuxtLink>
      </t-menu-item>
      <t-submenu v-for="group in groups" :key="group.name" :value="group.name">
        <template #icon><t-icon :name="group.icon" /></template>
        <template #title>
          <button type="button" class="group-title" :aria-expanded="expanded.includes(group.name)">
            {{ group.name }}
          </button>
        </template>
        <t-menu-item v-for="page in group.pages" :key="page.path" :value="page.path">
          <NuxtLink
            class="t-menu__item-link"
            :to="page.path"
            :title="page.title"
            :aria-current="page.path === current ? 'page' : undefined"
            @click="emit('navigate')"
          >
            {{ page.title }}
          </NuxtLink>
        </t-menu-item>
      </t-submenu>
    </t-menu>
    <t-empty v-if="!groups.length" size="small" title="没有匹配的文章" description="换个关键词试试" />
    <t-divider v-if="reportPath" />
    <NuxtLink v-if="reportPath" v-slot="{ href, navigate }" :to="reportPath" custom>
      <t-button variant="text" :href="href" block class="report" @click="goToReport($event, navigate)">
        <template #icon><t-icon name="chat-bubble-help" /></template>
        反馈与勘误
        <template #suffix><t-icon name="arrow-right" /></template>
      </t-button>
    </NuxtLink>
  </nav>
</template>
<script setup lang="ts">
import type { WikiGroup } from '#shared/wiki'
const props = defineProps<{ current: string; wikiGroups: WikiGroup[]; reportPath: string }>()
const emit = defineEmits<{ navigate: [] }>()
const { preference, resolvedTheme } = useSiteTheme()
// The server cannot resolve the browser's system preference during hydration.
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})
const menuTheme = computed(() => (!mounted.value && preference.value === 'system' ? 'light' : resolvedTheme.value))
function goToReport(event: MouseEvent, navigate: (e: MouseEvent) => unknown) {
  void navigate(event)
  emit('navigate')
}
const query = ref('')
const keyword = computed(() => query.value.trim().toLowerCase())
const groups = computed(() => {
  const q = keyword.value
  if (!q) return props.wikiGroups
  return props.wikiGroups
    .map(group => ({
      ...group,
      pages: group.pages.filter(page =>
        [group.name, page.title, page.description, page.markdown].join(' ').toLowerCase().includes(q)
      )
    }))
    .filter(group => group.pages.length)
})

const expanded = ref<string[]>([])
let beforeSearch: string[] = []
function revealCurrent() {
  if (keyword.value) return
  const group = props.wikiGroups.find(item => item.pages.some(p => p.path === props.current))
  if (group && !expanded.value.includes(group.name)) expanded.value = [...expanded.value, group.name]
}
watch(() => props.current, revealCurrent, { immediate: true })
watch(keyword, (value, previous) => {
  if (!previous) beforeSearch = expanded.value
  expanded.value = value ? groups.value.map(group => group.name) : beforeSearch
  if (!value) revealCurrent()
})
</script>
<style scoped>
.wiki-nav {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.wiki-nav :deep(.t-default-menu) {
  background: transparent;
}
.wiki-nav :deep(.t-menu--dark .t-submenu > .t-menu__item),
.wiki-nav :deep(.t-menu--dark .t-submenu > .t-menu__item .t-icon) {
  color: var(--td-text-color-primary);
}
.wiki-nav :deep(.t-submenu-icon path) {
  stroke: currentColor;
}
.wiki-nav :deep(.t-menu) {
  padding: 0;
  margin-top: 12px;
}
.group-title {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
  color: inherit;
}
.wiki-nav :deep(.t-menu__item:has(:focus-visible)) {
  outline: 2px solid var(--td-brand-color);
  outline-offset: -2px;
}
.wiki-nav :is(.group-title, .t-menu__item-link):focus {
  outline: 0;
}
.wiki-nav :deep(.t-menu__sub .t-menu__item) {
  height: var(--td-comp-size-m);
  line-height: var(--td-comp-size-m);
}
.wiki-nav .t-empty {
  margin-block: 22px;
}
.wiki-nav .t-divider {
  margin-block: 12px;
}
.report {
  justify-content: flex-start;
  color: var(--td-text-color-secondary);
  height: var(--td-comp-size-l);
  padding-inline: 16px 10px;
}
.report :deep(.t-button__text) {
  margin-right: auto;
}
</style>
