<template>
  <section class="wiki-editor">
    <PageHeader title="Wiki 管理">
      <template #actions>
        <t-button variant="outline" :disabled="!dirty || busy" @click="reset">还原</t-button>
        <t-button theme="primary" :disabled="!dirty" :loading="busy" @click="publish">发布 Wiki</t-button>
      </template>
    </PageHeader>
    <div class="status button-row">
      <span>版本 {{ publication.revision }} · {{ draft.groups.length }} 个分类 · {{ pages.length }} 篇文章</span>
      <t-tag variant="light" :theme="dirty ? 'warning' : 'success'">{{ dirty ? '草稿未发布' : '已发布' }}</t-tag>
      <span v-if="dirty">草稿保存在本机，发布后所有访客可见</span>
      <span v-else-if="publication.updatedAt">{{ formatDateTime(publication.updatedAt) }}</span>
    </div>
    <t-alert v-if="error" theme="error" class="mb-4">{{ error }}</t-alert>
    <t-alert v-if="storageError" theme="warning" class="mb-4">{{ storageError }}</t-alert>
    <div :inert="busy">
      <t-tabs v-model="tab" class="wiki-tabs">
        <t-tab-panel value="articles" label="文章" />
        <t-tab-panel value="groups" label="分类" />
        <t-tab-panel value="facilities" label="设施" />
        <t-tab-panel value="home" label="首页设置" />
      </t-tabs>
      <WikiArticleEditor v-if="tab === 'articles'" v-model:path="selected" :wiki="draft" @removed="clearMissingLinks" />

      <section v-else-if="tab === 'groups'" class="cms-panel">
        <div class="row-title">
          <h2>文章分类</h2>
          <t-button variant="outline" @click="addGroup"
            ><template #icon><t-icon name="add" /></template>新增分类</t-button
          >
        </div>
        <p class="note">分类顺序与前台目录一致。空分类仅在后台显示。</p>
        <div v-for="(group, index) in draft.groups" :key="index" class="record">
          <div class="row-title">
            <strong><t-icon :name="group.icon" /> {{ group.name }} · {{ group.pages.length }} 篇</strong>
            <WikiItemActions
              :items="draft.groups"
              :index="index"
              label="分类"
              :disable-delete="draft.groups.length === 1"
              :message="
                '将删除“' +
                group.name +
                '”及其中的 ' +
                group.pages.length +
                ' 篇文章，同时移除相关分布图标记和文章链接。'
              "
              @removed="clearMissingLinks"
            />
          </div>
          <div class="fields">
            <label class="cms-field">分类名称<t-input v-model="group.name" :maxlength="100" /></label>
            <label class="cms-field"
              >图标<t-select v-model="group.icon">
                <t-option v-for="(icon, i) in wikiIcons" :key="icon" :label="iconNames[i]" :value="icon"
                  ><t-icon :name="icon" /> {{ iconNames[i] }}</t-option
                >
              </t-select></label
            >
          </div>
          <label class="cms-field">分类简介<t-input v-model="group.description" :maxlength="500" /></label>
        </div>
      </section>

      <section v-else-if="tab === 'facilities'" class="cms-panel">
        <div class="row-title">
          <h2>设施总表</h2>
          <t-button variant="outline" @click="addFacility"
            ><template #icon><t-icon name="add" /></template>新增设施</t-button
          >
        </div>
        <p class="note">设施可关联一篇指南。填写 X / Y / Z 后，指南中将显示地图定位链接。</p>
        <div v-for="(row, index) in draft.facilities" :key="index" class="record">
          <div class="row-title">
            <strong>{{ row.name || '新设施' }}</strong>
            <WikiItemActions
              :items="draft.facilities"
              :index="index"
              label="设施"
              :message="'确定从总表中移除“' + row.name + '”？关联文章将保留。'"
            />
          </div>
          <div class="fields">
            <label class="cms-field">设施名称<t-input v-model="row.name" :maxlength="100" /></label>
            <label class="cms-field">开放状态<t-select v-model="row.status" :options="states" /></label>
            <label class="cms-field">区域<t-input v-model="row.area" :maxlength="100" /></label>
            <label class="cms-field"
              >入口坐标<t-input v-model="row.coords" placeholder="例如 23 / 65 / 589" :maxlength="60"
            /></label>
            <label class="cms-field">用途<t-input v-model="row.use" :maxlength="200" /></label>
            <label class="cms-field">关联文章<t-select v-model="row.path" filterable :options="optionalPages" /></label>
          </div>
        </div>
        <t-empty v-if="!draft.facilities.length" description="暂无设施" />
      </section>

      <section v-else class="cms-panel">
        <h2>目录首页</h2>
        <div class="fields">
          <label class="cms-field">Wiki 标题<t-input v-model="draft.title" :maxlength="100" /></label>
          <label class="cms-field"
            >反馈与勘误入口<t-select v-model="draft.reportPath" filterable :options="optionalPages"
          /></label>
        </div>
        <label class="cms-field">首页简介<t-textarea v-model="draft.description" :maxlength="500" :rows="2" /></label>
        <t-divider />
        <div class="row-title">
          <h2>设施分布图</h2>
          <t-button variant="outline" :disabled="!pages.length" @click="addPoint"
            ><template #icon><t-icon name="add" /></template>添加标记</t-button
          >
        </div>
        <p class="note">首页和文章共用这张示意图，标记按顺序排列。点击标记可以进入关联文章。</p>
        <div v-for="(point, index) in draft.points" :key="index" class="point-row">
          <span>{{ index + 1 }}</span>
          <t-input v-model="point.label" aria-label="标记名称" :maxlength="100" />
          <t-select v-model="point.path" aria-label="标记关联文章" filterable :options="pageOptions" />
          <WikiItemActions :items="draft.points" :index="index" label="标记" />
        </div>
        <t-empty v-if="!draft.points.length" description="暂无标记" />
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { facilityStates, wikiIcons, type WikiPublication } from '#shared/wiki'
const props = defineProps<{ initial: WikiPublication }>()
const { draft, publication, pages, dirty, busy, error, storageError, reset, publish, clearMissingLinks } =
  useWikiEditor(props.initial)
const tab = ref('articles')
const selected = ref('')
const iconNames = ['指南针', '工具', '地图', '书籍', '终端', '交通', '帮助', '旗帜', '收藏', '地点', '通知', '文件夹']
const states = facilityStates.map(value => ({ value, label: value }))
const pageOptions = computed(() =>
  pages.value.map(page => ({ label: page.title + ' · ' + page.path, value: page.path }))
)
const optionalPages = computed(() => [{ value: '', label: '不关联' }, ...pageOptions.value])
function addGroup() {
  draft.value.groups.unshift({ name: '新分类', icon: 'book-open', description: '', pages: [] })
}
function addFacility() {
  draft.value.facilities.unshift({ name: '', status: '待补充', area: '', coords: '', use: '', path: '' })
}
function addPoint() {
  draft.value.points.push({ label: '新标记', path: pages.value[0]!.path })
}
</script>

<style scoped>
.status,
.note {
  color: var(--td-text-color-secondary);
  margin: 0 0 16px;
}
.wiki-tabs {
  margin-bottom: 16px;
  scroll-margin-top: calc(var(--site-header-height) + 12px);
}
.wiki-tabs :deep(.t-tabs__nav-item-wrapper) {
  margin-inline: clamp(3px, 1vw, 14px);
  padding-inline: clamp(6px, 1vw, 10px);
}
.row-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.row-title strong {
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font: var(--td-font-title-medium);
}
.note {
  margin-top: 6px;
}
.record {
  border-top: 1px solid var(--td-component-border);
  padding-block: 18px 6px;
}
.fields,
.point-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.fields,
.record > label,
.cms-panel > label,
.point-row {
  margin: 14px 0;
}
.point-row {
  grid-template-columns: 26px minmax(0, 1fr) minmax(0, 2fr) auto;
  align-items: center;
}
.point-row > * {
  min-width: 0;
}
@media (max-width: 750px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .point-row {
    grid-template-columns: 24px minmax(0, 1fr);
    gap: 8px;
  }
  .point-row > :nth-child(n + 3) {
    grid-column: 2;
  }
}
</style>
