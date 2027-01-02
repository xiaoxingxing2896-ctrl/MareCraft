<template>
  <section class="history-page">
    <PageHeader title="历程记录">
      <template #actions>
        <t-button variant="outline" :loading="busy" @click="reload">
          <template #icon><t-icon name="refresh" /></template>刷新
        </t-button>
        <t-button theme="primary" @click="compose()">
          <template #icon><t-icon name="edit-1" /></template>{{ user ? '写记录' : '登录后发布' }}
        </t-button>
      </template>
    </PageHeader>
    <p class="summary">共 {{ data?.total ?? 0 }} 篇 · 按发布时间倒序排列</p>
    <t-alert v-if="error" theme="error">读取记录失败，请刷新重试。</t-alert>
    <div v-else-if="data?.items.length" class="feed" aria-live="polite">
      <article v-for="post in data.items" :key="post.id" class="post">
        <header class="post-header">
          <t-avatar size="36px" :image="post.avatar || undefined">{{ post.author[0]?.toUpperCase() }}</t-avatar>
          <div class="author">
            <strong>{{ post.author }}</strong>
            <time :datetime="post.createdAt"
              >{{ formatDateTime(post.createdAt) }}{{ post.updatedAt ? ' · 已编辑' : '' }}</time
            >
          </div>
          <template v-if="isAdmin || post.authorId === user?.id">
            <t-button variant="text" shape="square" title="编辑" aria-label="编辑记录" @click="compose(post)">
              <template #icon><t-icon name="edit-1" /></template>
            </t-button>
            <t-button
              variant="text"
              theme="danger"
              shape="square"
              title="删除"
              aria-label="删除记录"
              @click="remove(post)"
            >
              <template #icon><t-icon name="delete" /></template>
            </t-button>
          </template>
        </header>
        <h2>{{ post.title }}</h2>
        <p v-if="post.body" class="body">{{ post.body }}</p>
        <div v-if="post.images.length" class="photos" :style="{ '--columns': Math.min(post.images.length, 3) }">
          <button
            v-for="photo in post.images"
            :key="photo.id"
            type="button"
            :aria-label="'查看 ' + photo.name"
            @click="showPhoto(photo.id)"
          >
            <img
              loading="lazy"
              :src="'/api/history/images/' + photo.id + '?thumb=1'"
              :alt="photo.name"
              :width="photo.width"
              :height="photo.height"
            />
          </button>
        </div>
        <span v-if="post.images.length" class="photo-count">{{ post.images.length }} 张图片</span>
      </article>
      <t-button v-if="data.more" class="more" block variant="outline" :loading="busy" @click="loadMore"
        >加载更多</t-button
      >
    </div>
    <t-empty v-else-if="!busy" class="empty">
      <template #image><t-icon name="image-add" /></template>
      <template #title>还没有历程记录</template>
      <template #description>在这里分享第一张合影，或写下工程开工的那一天。</template>
    </t-empty>
    <ClientOnly>
      <HistoryComposer v-if="user" v-model:visible="writing" :post="editing" @saved="saved" />
      <t-image-viewer
        v-model:visible="viewing"
        v-model:index="photoIndex"
        :images="photos"
        :title="caption"
        close-on-overlay
      />
    </ClientOnly>
  </section>
</template>

<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import type { HistoryPage, HistoryPost } from '#shared/history'

useSeoMeta({ title: '历程记录', description: 'MareCraft 玩家分享的建设手记、旅行故事与服务器相册。' })
const { user, isAdmin } = useAuth()
const login = useAuthDialog()
const { data, error, pending, refresh } = await useFetch<HistoryPage>('/api/history')
const loading = ref(false)
const busy = computed(() => pending.value || loading.value)
const editing = ref<HistoryPost>()
const writing = ref(false)
const viewing = ref(false)
const photoIndex = ref(0)
const gallery = computed(() => (data.value?.items || []).flatMap(post => post.images.map(photo => ({ post, photo }))))
const photos = computed(() =>
  gallery.value.map(({ photo }) => ({
    mainImage: '/api/history/images/' + photo.id,
    thumbnail: '/api/history/images/' + photo.id + '?thumb=1',
    download: false
  }))
)
const caption = computed(() => {
  const post = gallery.value[photoIndex.value]?.post
  return post ? [post.title, post.author, formatDateTime(post.createdAt)].join(' · ') : ''
})
function showPhoto(id: string) {
  photoIndex.value = gallery.value.findIndex(item => item.photo.id === id)
  viewing.value = true
}
function compose(post?: HistoryPost) {
  if (!user.value) return login.open()
  editing.value = post
  writing.value = true
}
async function reload() {
  if (busy.value) return
  await refresh()
}
async function loadMore() {
  const before = data.value?.items.at(-1)?.id
  if (busy.value || !before) return
  loading.value = true
  try {
    const result = await $fetch<HistoryPage>('/api/history', { query: { before } })
    data.value = { ...result, items: [...(data.value?.items || []), ...result.items] }
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  } finally {
    loading.value = false
  }
}
async function saved(post: HistoryPost) {
  MessagePlugin.success(editing.value ? '修改已保存' : '记录已发布')
  if (editing.value && data.value) {
    data.value = { ...data.value, items: data.value.items.map(item => (item.id === post.id ? post : item)) }
    return
  }
  await reload()
}
async function remove(post: HistoryPost) {
  if (
    busy.value ||
    !(await confirmAction('删除记录', '将删除《' + post.title + '》及其全部图片，删除后无法恢复。', '删除'))
  )
    return
  try {
    await $fetch('/api/history/' + post.id, { method: 'DELETE', query: { revision: post.revision } })
    if (data.value)
      data.value = {
        ...data.value,
        total: data.value.total - 1,
        items: data.value.items.filter(item => item.id !== post.id)
      }
    if (!data.value?.items.length) await reload()
    MessagePlugin.success('记录已删除')
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  }
}
</script>

<style scoped>
.history-page {
  width: min(100%, 920px);
  margin: auto;
  padding: clamp(28px, 5vw, 64px) var(--page-gutter) 64px;
}
.history-page :deep(.page-header) {
  margin-bottom: 10px;
}
.summary,
.photo-count,
time {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.summary {
  margin: 0 0 26px;
}
.feed {
  border-top: 1px solid var(--td-component-border);
}
.post {
  padding: 30px 0;
  border-bottom: 1px solid var(--td-component-border);
  overflow-wrap: anywhere;
}
.post-header {
  display: flex;
  align-items: center;
  gap: 10px;
}
.author {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 2px;
}
.author strong {
  font-weight: 500;
}
h2 {
  margin: 20px 0 0;
  font: var(--td-font-title-large);
  font-weight: 600;
}
.body {
  margin: 10px 0 0;
  white-space: pre-wrap;
  line-height: 1.9;
  font-size: 15px;
}
.photos {
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  gap: 8px;
  margin-top: 18px;
}
.photos button {
  background: var(--td-bg-color-secondarycontainer);
  border: 0;
  padding: 0;
  border-radius: var(--td-radius-medium);
  overflow: hidden;
  cursor: zoom-in;
}
.photos img {
  width: 100%;
  height: auto;
  display: block;
  object-fit: cover;
  aspect-ratio: 4/3;
}
.photos button:only-child img {
  max-height: 480px;
  object-fit: contain;
  aspect-ratio: auto;
}
.photos button:hover {
  opacity: 0.86;
}
.photo-count {
  display: block;
  margin-top: 8px;
}
.more {
  margin-top: 24px;
}
.history-page .empty {
  padding: 12vh 20px;
  border: 1px dashed var(--td-component-border);
  border-radius: var(--td-radius-large);
}
.empty :deep(.t-empty__image) {
  font-size: 44px;
  color: var(--td-brand-color);
}
@media (max-width: 600px) {
  .post {
    padding-block: 20px;
  }
  .photos {
    gap: 4px;
  }
  .post-header {
    gap: 5px;
  }
}
</style>
