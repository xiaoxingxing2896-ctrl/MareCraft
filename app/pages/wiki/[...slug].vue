<template>
  <section class="wiki-shell">
    <aside class="desktop-nav">
      <WikiNav :current="path" :wiki-groups="wikiGroups" :report-path="wiki.reportPath" />
    </aside>
    <ClientOnly>
      <t-drawer v-model:visible="drawer" placement="left" size="min(340px, 88vw)" :header="wiki.title" :footer="false">
        <WikiNav :current="path" :wiki-groups="wikiGroups" :report-path="wiki.reportPath" @navigate="drawer = false" />
      </t-drawer>
    </ClientOnly>
    <div :key="path" class="wiki-content">
      <div class="breadcrumb">
        <t-button class="contents" variant="outline" size="small" @click="drawer = true">
          <template #icon><t-icon name="menu-unfold" /></template>目录
        </t-button>
        <t-breadcrumb v-if="article && group">
          <t-breadcrumb-item><NuxtLink to="/wiki">Wiki</NuxtLink></t-breadcrumb-item>
          <t-breadcrumb-item v-if="group.pages[0] !== article">
            <NuxtLink :to="group.pages[0]!.path">{{ group.name }}</NuxtLink>
          </t-breadcrumb-item>
          <t-breadcrumb-item>{{ article.title }}</t-breadcrumb-item>
        </t-breadcrumb>
      </div>
      <template v-if="!article">
        <h1>{{ wiki.title }}</h1>
        <p class="lead">{{ wiki.description }}</p>
        <div class="groups">
          <NuxtLink v-for="item in wikiGroups" :key="item.name" :to="item.pages[0]!.path">
            <t-icon :name="item.icon" />
            <div>
              <strong>{{ item.name }}</strong><span>{{ item.description }}</span>
            </div>
            <t-icon name="chevron-right" />
          </NuxtLink>
        </div>
        <template v-if="wiki.points.length">
          <h2>设施分布图</h2>
          <p>
            点击标记进入对应指南。示意图仅供索引<span v-if="facilitiesPage"
              >，具体位置请查阅 <NuxtLink :to="facilitiesPage.path">{{ facilitiesPage.title }}</NuxtLink></span
            >。
          </p>
          <WikiMap :points="wiki.points" />
        </template>
        <h2>全部文章</h2>
        <section v-for="item in wikiGroups" :key="item.name" class="index-row">
          <strong>{{ item.name }}</strong>
          <nav>
            <NuxtLink v-for="entry in item.pages" :key="entry.path" :to="entry.path">{{ entry.title }}</NuxtLink>
          </nav>
        </section>
      </template>
      <article v-else-if="group">
        <h1>{{ article.title }}</h1>
        <p class="lead">{{ article.description }}</p>
        <WikiFacilities
          v-if="article.widget === 'facilities'"
          :facilities="wiki.facilities"
          :map-path="mapPage?.path"
        />
        <WikiMap v-else-if="article.widget === 'map'" :points="wiki.points" />
        <WikiTransit v-else-if="['transit', 'lines', 'stations'].includes(article.widget)" :mode="article.widget" />
        <ol v-else-if="article.widget === 'guide'" class="steps">
          <li v-for="entry in group.pages.filter(p => p !== article)" :key="entry.path">
            <NuxtLink :to="entry.path">{{ entry.title }}</NuxtLink> · {{ entry.description }}
          </li>
        </ol>
        <template v-if="facilityRows.length">
          <div v-for="row in facilityRows" :key="row.name" class="facility-detail">
            <t-tag variant="light" :theme="row.status === '已开放' ? 'success' : 'default'">{{ row.status }}</t-tag>
            <strong>{{ row.name }}</strong>{{ row.area }} {{ row.coords }}
            <NuxtLink v-if="row.coords" :to="mapUrl(row.coords)">地图定位 <t-icon name="location" /></NuxtLink>
          </div>
        </template>
        <WikiMarkdown :source="article.markdown" />
        <nav class="pages" aria-label="相邻文章">
          <NuxtLink :to="previous?.path || '/wiki'"
            ><t-icon name="chevron-left" />{{ previous?.title || '目录首页' }}</NuxtLink
          >
          <NuxtLink :to="next?.path || '/wiki'"
            >{{ next?.title || '目录首页' }}<t-icon name="chevron-right"
          /></NuxtLink>
        </nav>
      </article>
    </div>
  </section>
</template>
<script setup lang="ts">
import type { WikiPublication } from '#shared/wiki'

definePageMeta({ key: 'wiki' })
const route = useRoute()
const { data, error } = await useFetch<WikiPublication>('/api/wiki', { key: 'public-wiki' })
if (!data.value) throw createError({ statusCode: error.value?.statusCode || 500, message: 'Wiki 加载失败' })
const wiki = data.value.wiki
const wikiGroups = wiki.groups.filter(g => g.pages.length)
const wikiPages = wikiGroups.flatMap(g => g.pages)
const facilitiesPage = wikiPages.find(page => page.widget === 'facilities')
const mapPage = wikiPages.find(page => page.widget === 'map')
const path = computed(() => route.path.replace(/\/+$/, ''))
const index = computed(() => wikiPages.findIndex(p => p.path === path.value))
const article = computed(() => wikiPages[index.value])
const group = computed(() => wikiGroups.find(item => item.pages.some(page => page.path === path.value)))
const previous = computed(() => wikiPages[index.value - 1])
const next = computed(() => wikiPages[index.value + 1])
const facilityRows = computed(() => wiki.facilities.filter(row => row.path === path.value))
function checkArticle() {
  if (path.value !== '/wiki' && !article.value) showError({ statusCode: 404, message: '未找到这篇 Wiki 文章' })
}
watch(path, checkArticle, { immediate: true })
const drawer = ref(false)
function mapUrl(coords: string) {
  const [x, , z] = coords.split('/').map(value => value.trim())
  return { path: '/map', query: { x, z } }
}
useSeoMeta({
  title: () => (article.value ? article.value.title + ' · ' + wiki.title : wiki.title),
  description: () => article.value?.description || wiki.description
})
</script>
<style scoped>
.wiki-shell {
  --wiki-inset: 36px;
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  max-width: var(--page-content-width);
  margin: auto;
  padding: var(--wiki-inset) var(--page-gutter);
  gap: clamp(32px, 5vw, 78px);
}
@media (min-width: 901px) {
  :global(html:has(.wiki-shell)) {
    scrollbar-gutter: stable;
  }
}
.desktop-nav {
  position: sticky;
  top: calc(var(--site-header-height) + var(--wiki-inset));
  align-self: start;
  max-height: calc(100dvh - var(--site-header-height) - 2 * var(--wiki-inset));
  overflow: auto;
  overscroll-behavior: contain;
  padding-right: 14px;
  border-right: 1px solid var(--td-component-border);
}
.wiki-content {
  min-width: 0;
  max-width: 880px;
  padding-bottom: 28px;
  overflow-wrap: anywhere;
  font-size: 15px;
  line-height: 1.85;
}
.breadcrumb {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 18px;
}
.breadcrumb:empty,
.breadcrumb .contents {
  display: none;
}
h1,
h2 {
  color: var(--td-text-color-primary);
  font-weight: 600;
  line-height: 1.4;
}
h1 {
  font-size: clamp(28px, 3vw, 36px);
  margin: 0 0 12px;
}
h2 {
  font-size: 21px;
  margin: 36px 0 12px;
  scroll-margin-top: calc(var(--site-header-height) + 28px);
}
h2 a:hover {
  color: var(--td-brand-color);
}
p {
  margin: 0 0 14px;
}
.lead {
  color: var(--td-text-color-secondary);
  margin-bottom: 28px;
}
.groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.groups a {
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-medium);
  padding: 18px;
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--td-bg-color-container);
}
.groups a:hover {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.groups .t-icon {
  font-size: 22px;
  color: var(--td-brand-color);
  flex: none;
}
.groups .t-icon:last-child {
  font-size: 16px;
  margin-left: auto;
  color: var(--td-text-color-secondary);
}
.groups span {
  display: block;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
  margin-top: 4px;
}
.facility-detail {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  padding: 12px 16px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-medium);
  margin-block: 12px;
}
.steps {
  padding-left: 22px;
  line-height: 2.25;
}
.pages,
.index-row {
  display: flex;
  gap: 16px;
  align-items: baseline;
  padding-block: 16px;
  border-top: 1px solid var(--td-component-border);
  font-size: 14px;
}
.pages {
  margin-top: 44px;
  justify-content: space-between;
}
.pages a,
.index-row a,
p a,
.steps a,
.facility-detail a {
  color: var(--td-brand-color);
}
.pages a:hover,
.index-row a:hover,
p a:hover,
.steps a:hover,
.facility-detail a:hover {
  text-decoration: underline;
}
.index-row strong {
  min-width: 86px;
}
.index-row nav {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
}
@media (max-width: 900px) {
  .wiki-shell {
    display: block;
    padding-top: 20px;
  }
  .breadcrumb .contents {
    display: inline-flex;
    flex: none;
  }
  .breadcrumb :deep(.t-breadcrumb) {
    min-width: 0;
    flex-wrap: wrap;
  }
  .desktop-nav {
    display: none;
  }
}
@media (max-width: 620px) {
  .groups {
    grid-template-columns: 1fr;
  }
  .groups a {
    padding: 14px;
  }
  .index-row {
    display: block;
  }
  .index-row nav {
    margin-top: 8px;
  }
}
</style>
