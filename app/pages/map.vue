<template>
  <MapViewport class="world-page" @keydown.esc="panel = ''">
    <WorldTerrain
      ref="terrain"
      :initial="initial"
      :tiles="tiles"
      :markers="filtered"
      @hover="cursor = $event"
      @point="selectPoint"
      @select="select"
      @status="tileStatus = $event"
    />
    <div class="map-float map-tools map-menu">
      <t-select
        v-model="world"
        :options="worldOptions"
        aria-label="选择世界"
        borderless
        :popup-props="{ overlayClassName: 'map-options' }"
      />
      <t-divider layout="vertical" />
      <t-button
        variant="text"
        :theme="panel === 'list' ? 'primary' : 'default'"
        @click="toggle('list')"
        aria-label="标注列表"
      >
        <template #icon><t-icon name="view-list" /></template>标注
      </t-button>
      <t-button variant="text" shape="square" title="坐标跳转" aria-label="坐标跳转" @click="toggle('jump')">
        <template #icon><t-icon name="focus" /></template>
      </t-button>
    </div>
    <MapZoomControls class="map-zoom" @zoom="terrain?.zoom($event)" @reset="reset" />
    <div class="map-float map-coords" title="水平坐标">X {{ cursor.x }}　Z {{ cursor.z }}</div>
    <div v-if="status" class="map-float map-status">
      {{ status }}
      <t-button v-if="canRetry" size="small" variant="text" theme="primary" @click="loadTerrain()">重试</t-button>
    </div>
    <aside v-if="panel" class="map-float map-panel">
      <header>
        <strong>{{ panel === 'list' ? '标注列表' : panel === 'jump' ? '坐标跳转' : selected?.title }}</strong>
        <t-button size="small" shape="square" variant="text" aria-label="关闭面板" @click="panel = ''">
          <template #icon><t-icon name="close" /></template>
        </t-button>
      </header>
      <template v-if="panel === 'list'">
        <div class="two-col">
          <t-input v-model="search" placeholder="搜索标注" clearable aria-label="搜索标注" />
          <t-select
            v-model="filter"
            :options="filterOptions"
            :popup-props="{ overlayClassName: 'map-options' }"
            aria-label="筛选标注类别"
          />
        </div>
        <t-alert v-if="markersError" theme="error"
          >标注加载失败<t-button variant="text" @click="refresh()">重试</t-button></t-alert
        >
        <t-empty
          v-else-if="!filtered.length"
          size="small"
          :description="search || filter ? '没有符合条件的标注' : '点击地图添加标注'"
        />
        <button v-for="item in filtered" :key="item.id" type="button" class="marker-row" @click="select(item)">
          <span>{{ item.icon || categoryFor(item.category).icon }}</span>
          <span
            >{{ item.title }} <t-tag v-if="!item.isPublic" size="small">私有</t-tag>
            <small>{{ categoryFor(item.category).label }} · {{ item.author }} · X {{ item.x }} Z {{ item.z }}</small>
          </span>
        </button>
        <footer class="marker-meta mt-4">
          <a class="inline-link" href="https://leafletjs.com/" target="_blank" rel="noreferrer">Leaflet</a>
          <template v-if="source === 'public'">
            · 公开地形来自
            <a class="inline-link" href="https://mmap.worldeternal.xyz/" target="_blank" rel="noreferrer"
              >MareCraft 地图</a
            ></template
          >
          <template v-else-if="source === 'local'"> · 本地瓦片</template>
        </footer>
      </template>
      <form v-else-if="panel === 'jump'" class="marker-form" @submit.prevent="jump">
        <div class="two-col">
          <label class="cms-field"
            >X 坐标<t-input-number v-model="destination.x" theme="normal" aria-label="X 坐标"
          /></label>
          <label class="cms-field"
            >Z 坐标<t-input-number v-model="destination.z" theme="normal" aria-label="Z 坐标"
          /></label>
        </div>
        <t-button block type="submit" theme="primary">跳转</t-button>
      </form>
      <template v-else-if="selected">
        <span class="marker-meta"
          >{{ categoryFor(selected.category).label }} · {{ selected.author }} ·
          {{ selected.isPublic ? '公开' : '私有' }}</span
        >
        <p class="marker-desc">{{ selected.description || '暂无描述' }}</p>
        <p>X {{ selected.x }}　Z {{ selected.z }}</p>
        <div v-if="isAdmin || selected.authorId === user?.id" class="button-row">
          <t-button variant="outline" size="small" @click="edit(selected)">编辑标注</t-button>
          <t-button variant="text" size="small" theme="danger" @click="remove(selected)">删除标注</t-button>
        </div>
      </template>
    </aside>
    <ClientOnly>
      <t-dialog
        v-model:visible="editing"
        :header="editingId ? '编辑标注' : '添加标注'"
        width="min(432px,94vw)"
        placement="center"
        :confirm-btn="{ content: '保存', loading: busy }"
        :close-on-esc-keydown="!busy"
        :close-btn="!busy"
        :cancel-btn="{ disabled: busy }"
        @confirm="save"
        :close-on-overlay-click="false"
      >
        <form class="marker-form" @submit.prevent="save">
          <span>{{ worldNames[world] }} · X {{ draft.x }}　Z {{ draft.z }}</span>
          <label class="cms-field"
            >标题<t-input v-model="draft.title" :maxlength="80" aria-label="标注标题" placeholder="输入地点名称"
          /></label>
          <div class="two-col">
            <label class="cms-field"
              >类别<t-select v-model="draft.category" :options="categories" aria-label="标注类别"
            /></label>
            <label class="cms-field"
              >自定义图标<t-input v-model="draft.icon" placeholder="最多 3 个字符" aria-label="自定义图标"
            /></label>
          </div>
          <label class="cms-field"
            >描述<t-textarea v-model="draft.description" :maxlength="1000" aria-label="标注描述"
          /></label>
          <t-checkbox v-model="draft.isPublic">公开标注，所有访客可见</t-checkbox>
          <t-alert v-if="error" theme="error">{{ error }}</t-alert>
        </form>
      </t-dialog>
    </ClientOnly>
  </MapViewport>
</template>
<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import {
  categories,
  categoryFor,
  coordinateLimit,
  tileSize,
  worldNames,
  worldOptions,
  worlds,
  type Coords,
  type World,
  type MarkerInput,
  type WorldMarker,
  type MapTile,
  type Terrain
} from '#shared/world'

useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })
useSeoMeta({ title: '世界地图', description: '探索 MareCraft 主世界、下界与末地的地形和玩家标注。' })
const { user, isAdmin } = useAuth()
const login = useAuthDialog()
const query = useRoute().query
const world = ref<World>(worlds.includes(query.world as World) ? (query.world as World) : 'overworld')
const valid = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= coordinateLimit
const coord = (v: unknown) => (valid(Number(v)) ? Number(v) : 0)
const origin = { x: 0, z: 0 }
let home = origin
const initial = { x: coord(query.x), z: coord(query.z) }
const cursor = ref<Coords>({ ...initial })
const destination = ref<Coords>({ ...initial })
const terrain = useTemplateRef('terrain')
const source = ref<Terrain['source']>()
const tiles = shallowRef<MapTile[]>([])
const tileStatus = ref('')
const terrainError = ref('')
const loading = ref(true)
const status = computed(() => (loading.value ? '加载地形中…' : terrainError.value || tileStatus.value))
const canRetry = computed(() => !!terrainError.value || tileStatus.value.includes('失败'))
const panel = ref<'' | 'jump' | 'list' | 'details'>('')
const search = ref('')
const filter = ref('')
const filterOptions = [{ label: '全部类别', value: '' }, ...categories]
const {
  data: markers,
  error: markersError,
  refresh
} = await useFetch<WorldMarker[]>('/api/map/markers', { query: { world }, watch: [user] })
const filtered = computed(() =>
  (markers.value || []).filter(
    item =>
      item.world === world.value &&
      (item.isPublic || item.authorId === user.value?.id) &&
      (!filter.value || filter.value === item.category) &&
      (item.title + ' ' + item.description + ' ' + item.author)
        .toLowerCase()
        .includes(search.value.trim().toLowerCase())
  )
)
const selected = ref<WorldMarker>()
const editing = ref(false)
const editingId = ref<number>()
const busy = ref(false)
const error = ref('')
function blank(point: Coords): MarkerInput {
  return { ...point, world: world.value, title: '', description: '', category: 'landmark', icon: '', isPublic: true }
}
const draft = ref<MarkerInput>(blank(initial))
let request: AbortController | undefined
async function loadTerrain(autoCenter = false) {
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  source.value = undefined
  terrainError.value = ''
  tiles.value = []
  try {
    const result = await $fetch<Terrain>('/api/map/tiles', {
      query: { world: world.value },
      signal: controller.signal,
      retry: 1,
      retryDelay: 450,
      retryStatusCodes: [502, 503, 504]
    })
    if (!controller.signal.aborted) {
      home = origin
      source.value = result.source
      tiles.value = result.tiles
      // Local worlds can have coverage far away from the origin.
      if (
        result.source === 'local' &&
        result.tiles.length &&
        !result.tiles.some(tile => tile.x <= 0 && tile.z <= 0 && tile.x + tileSize > 0 && tile.z + tileSize > 0)
      ) {
        const half = tileSize / 2
        const distance = (tile: MapTile) => Math.hypot(tile.x + half, tile.z + half)
        const nearest = result.tiles.reduce((a, b) => (distance(a) < distance(b) ? a : b))
        home = { x: nearest.x + half, z: nearest.z + half }
        if (autoCenter) terrain.value?.jump(home, 0, false)
      }
    }
  } catch {
    if (!controller.signal.aborted) terrainError.value = '地形加载失败'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
onMounted(() => loadTerrain(query.x === undefined && query.z === undefined))
onBeforeUnmount(() => request?.abort())
watch(world, () => {
  panel.value = ''
  search.value = filter.value = ''
  destination.value = { ...origin }
  selected.value = undefined
  home = origin
  terrain.value?.jump(home, 0, false)
  void loadTerrain(true)
})
function toggle(name: 'list' | 'jump') {
  panel.value = panel.value === name ? '' : name
}
function reset() {
  terrain.value?.jump(home, 0)
}
function jump() {
  if (!valid(destination.value.x) || !valid(destination.value.z)) {
    MessagePlugin.warning('请输入有效的整数坐标')
    return
  }
  terrain.value?.jump(destination.value)
  panel.value = ''
}
function select(item: WorldMarker) {
  selected.value = item
  panel.value = 'details'
  terrain.value?.jump(item, 0)
}
function selectPoint(point: Coords) {
  if (panel.value) {
    panel.value = ''
    return
  }
  if (!user.value) {
    login.open()
    return
  }
  editingId.value = undefined
  error.value = ''
  draft.value = blank(point)
  editing.value = true
}
function edit(item: WorldMarker) {
  editingId.value = item.id
  error.value = ''
  draft.value = { ...item }
  editing.value = true
}
async function save() {
  if (busy.value) return
  if (!draft.value.title.trim()) {
    error.value = '请填写标注标题'
    return
  }
  if (Array.from(draft.value.icon.trim()).length > 3) {
    error.value = '图标最多 3 个字符'
    return
  }
  busy.value = true
  try {
    const id = editingId.value
    await $fetch(id ? '/api/map/markers/' + id : '/api/map/markers', { method: id ? 'PUT' : 'POST', body: draft.value })
    editing.value = false
    panel.value = ''
    search.value = filter.value = ''
    await refresh()
    MessagePlugin.success('标注已保存')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function remove(marker: WorldMarker) {
  if (!(await confirmAction('删除标注', '确定删除“' + marker.title + '”？', '删除'))) return
  try {
    await $fetch('/api/map/markers/' + marker.id, { method: 'DELETE', query: { revision: marker.revision } })
    panel.value = ''
    await refresh()
    MessagePlugin.success('标注已删除')
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  }
}
</script>
<style scoped>
.map-float {
  z-index: 1;
}
.map-menu :deep(.t-select__wrap) {
  width: 104px;
}
.map-menu .t-divider {
  margin-inline: 2px;
}
.map-coords {
  left: var(--map-inset);
  bottom: var(--map-bottom);
  padding: 7px 10px;
  font: var(--td-font-body-small);
  font-variant-numeric: tabular-nums;
  max-width: calc(100% - 166px);
  pointer-events: none;
}
.map-status {
  display: flex;
  align-items: center;
  top: var(--map-inset);
  right: var(--map-inset);
  padding: 6px 12px;
  font: var(--td-font-body-small);
}
.map-panel {
  left: var(--map-inset);
  top: calc(var(--map-inset) + 54px);
  width: min(328px, 100% - 2 * var(--map-inset));
  max-height: calc(100% - var(--map-inset) - var(--map-bottom) - 112px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 14px;
  overflow-wrap: anywhere;
}
.map-panel header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: var(--td-font-title-medium);
  margin-bottom: 12px;
}
.marker-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  padding: 2px;
}
.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.two-col :deep(.t-input-number) {
  width: 100%;
}
.marker-row {
  width: 100%;
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 6px;
  font: inherit;
  color: inherit;
  text-align: left;
  background: none;
  cursor: pointer;
  border: 0;
  border-bottom: 1px solid var(--td-component-border);
  overflow-wrap: anywhere;
}
.marker-row:hover {
  background: var(--td-bg-color-container-hover);
}
.marker-row small,
.marker-meta {
  display: block;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.map-panel .t-empty {
  margin-block: 18px;
}
.marker-desc {
  white-space: pre-wrap;
}
@media (max-width: 570px) {
  .map-status {
    top: auto;
    bottom: calc(var(--map-bottom) + 50px);
    left: var(--map-inset);
    right: auto;
  }
  .map-panel {
    z-index: 2;
  }
}
</style>
