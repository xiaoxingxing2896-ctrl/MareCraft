<template>
  <div class="article-layout">
    <aside class="cms-panel catalog" aria-label="文章列表">
      <div class="row-title">
        <h2>文章列表</h2>
        <t-button variant="outline" size="small" @click="openAddress(true)">
          <template #icon><t-icon name="add" /></template>新增文章
        </t-button>
      </div>
      <t-input v-model="search" clearable placeholder="搜索标题或地址" aria-label="搜索文章">
        <template #prefix><t-icon name="search" /></template>
      </t-input>
      <nav class="article-list">
        <div v-for="group in filtered" :key="group.name">
          <h3><t-icon :name="group.icon" />{{ group.name }}</h3>
          <t-button
            v-for="item in group.pages"
            :key="item.path"
            block
            :variant="item === article ? 'base' : 'text'"
            :theme="item === article ? 'primary' : 'default'"
            :aria-pressed="item === article"
            :title="item.title"
            @click="path = item.path"
          >
            {{ item.title || '未命名文章' }}
          </t-button>
        </div>
        <t-empty v-if="!filtered.length" size="small" description="没有匹配的文章" />
      </nav>
    </aside>
    <section v-if="article && group" class="cms-panel article-form">
      <div class="row-title">
        <h2>编辑文章</h2>
        <WikiItemActions
          :index="group.pages.indexOf(article)"
          :items="group.pages"
          label="文章"
          :message="'将删除《' + article.title + '》及其分布图标记，并解除相关设施和反馈入口的关联。'"
          @removed="emit('removed')"
        />
      </div>
      <div class="address">
        <span>{{ article.path }}</span>
        <t-button variant="text" theme="primary" size="small" @click="openAddress(false)">修改地址</t-button>
      </div>
      <label class="cms-field">文章标题<t-input v-model="article.title" :maxlength="100" /></label>
      <div class="fields">
        <label class="cms-field">所属分类<t-select v-model="groupIndex" :options="groupOptions" /></label>
        <label class="cms-field">页面组件<t-select v-model="article.widget" :options="widgets" /></label>
      </div>
      <label class="cms-field"
        >文章简介<t-textarea v-model="article.description" :maxlength="500" :autosize="{ minRows: 2, maxRows: 5 }"
      /></label>
      <LazyWikiMarkdownEditor :key="article.path" v-model="article.markdown" />
    </section>
    <div v-else class="cms-panel"><t-empty description="点击新增文章开始编写" /></div>
  </div>
  <ClientOnly>
    <t-dialog
      v-model:visible="dialog"
      :header="creating ? '新增文章' : '修改文章地址'"
      width="min(460px,94vw)"
      :confirm-btn="creating ? '添加到草稿' : '应用到草稿'"
      :close-on-overlay-click="false"
      @confirm="applyAddress"
    >
      <form class="account-form" @submit.prevent="applyAddress">
        <template v-if="creating">
          <label class="cms-field">文章标题<t-input v-model="title" :maxlength="100" /></label>
          <label class="cms-field">所属分类<t-select v-model="destination" :options="groupOptions" /></label>
        </template>
        <label class="cms-field"
          >文章地址
          <t-input v-model="slug" :maxlength="154" :placeholder="creating ? '留空自动生成' : '例如 start/intro'">
            <template #prefix>/wiki/</template>
          </t-input>
          <span class="cms-field__hint">使用小写字母、数字、短横线或下划线，可用 / 分级。</span>
        </label>
        <t-alert v-if="!creating" theme="warning"
          >改址后原链接将失效，设施、分布图和反馈入口会同步更新。请手动检查正文中的链接。</t-alert
        >
        <t-alert v-if="formError" theme="error">{{ formError }}</t-alert>
      </form>
    </t-dialog>
  </ClientOnly>
</template>

<script setup lang="ts">
import { wikiPath, wikiWidgets, type WikiContent } from '#shared/wiki'

const props = defineProps<{ wiki: WikiContent }>()
const path = defineModel<string>('path', { required: true })
const emit = defineEmits<{ removed: [] }>()
const search = ref('')
const pages = computed(() => props.wiki.groups.flatMap(g => g.pages))
const article = computed(() => pages.value.find(p => p.path === path.value) ?? pages.value[0])
const group = computed(() => props.wiki.groups.find(g => g.pages.some(p => p === article.value)))
const groupOptions = computed(() => props.wiki.groups.map((g, i) => ({ label: g.name, value: i })))
const widgets = Object.entries(wikiWidgets).map(([value, label]) => ({ label, value }))
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return props.wiki.groups
    .map(g => ({
      ...g,
      pages: g.pages.filter(p => [p.title, p.path, g.name].some(str => str.toLowerCase().includes(q)))
    }))
    .filter(g => g.pages.length)
})
// Keep the selected article stable when its position or parent changes.
watch(
  article,
  page => {
    if (page) path.value = page.path
  },
  { immediate: true }
)
const groupIndex = computed({
  get: () => (group.value ? props.wiki.groups.indexOf(group.value) : 0),
  set: (index: number) => {
    const from = group.value
    const to = props.wiki.groups[index]
    const item = article.value
    if (!item || !from || !to || to === from) return
    from.pages.splice(from.pages.indexOf(item), 1)
    to.pages.push(item)
  }
})
const dialog = ref(false)
const creating = ref(false)
const title = ref('')
const slug = ref('')
const destination = ref(0)
const formError = ref('')
function openAddress(create: boolean) {
  creating.value = create
  title.value = formError.value = ''
  slug.value = create ? '' : article.value!.path.slice(6)
  destination.value = groupIndex.value
  dialog.value = true
}
function applyAddress() {
  if (creating.value && !title.value.trim()) {
    formError.value = '请填写文章标题'
    return
  }
  const suffix = slug.value.trim() || (creating.value ? 'article-' + Date.now().toString(36) : '')
  const next = '/wiki/' + suffix
  if (!wikiPath.test(next)) {
    formError.value = '请检查文章地址格式'
    return
  }
  if (pages.value.some(p => p.path === next && (creating.value || p !== article.value))) {
    formError.value = '该地址已被其他文章使用'
    return
  }
  if (creating.value) {
    props.wiki.groups[destination.value]!.pages.push({
      title: title.value.trim(),
      path: next,
      description: '',
      widget: 'article',
      markdown: ''
    })
  } else if (article.value) {
    const old = article.value.path
    if (props.wiki.reportPath === old) props.wiki.reportPath = next
    for (const link of [...props.wiki.facilities, ...props.wiki.points]) {
      if (link.path === old) link.path = next
    }
    article.value.path = next
  }
  search.value = ''
  path.value = next
  dialog.value = false
}
</script>

<style scoped>
.article-layout {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.catalog,
.article-form {
  min-width: 0;
  margin: 0;
}
.catalog {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: calc(100dvh - var(--site-header-height) - 44px);
  padding: 16px;
  position: sticky;
  top: calc(var(--site-header-height) + 16px);
}
.article-list {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.article-list .t-button {
  margin-top: 3px;
  justify-content: flex-start;
}
.article-list :deep(.t-button__text) {
  overflow: hidden;
  text-overflow: ellipsis;
}
h3 {
  margin: 12px 0 6px;
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.article-list > div:first-child h3 {
  margin-top: 0;
}
.row-title,
.address {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.address {
  justify-content: flex-start;
  margin-top: 4px;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font: var(--td-font-title-medium);
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.cms-field {
  margin-top: 14px;
}
@media (max-width: 1100px) {
  .article-layout {
    grid-template-columns: 208px minmax(0, 1fr);
  }
}
@media (max-width: 880px) {
  .article-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .catalog {
    max-height: 300px;
    position: static;
  }
}
@media (max-width: 600px) {
  .fields {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
