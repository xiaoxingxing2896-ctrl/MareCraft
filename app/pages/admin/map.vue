<template>
  <div class="cms-editor">
    <PageHeader title="世界地图" />
    <t-alert v-if="error" theme="error"
      >无法读取地形配置 <t-button variant="text" @click="refresh()">重试</t-button></t-alert
    >
    <template v-else-if="data">
      <section class="cms-panel">
        <h2 class="cms-panel__title">地形来源</h2>
        <t-radio-group v-model="source" :disabled="busy" variant="default-filled">
          <t-radio-button value="public">公开地形</t-radio-button>
          <t-radio-button value="local">本地瓦片</t-radio-button>
        </t-radio-group>
        <p class="help">
          公开地形来自
          <a class="inline-link" href="https://mmap.worldeternal.xyz/" target="_blank" rel="noopener noreferrer"
            >mmap.worldeternal.xyz</a
          >。切换来源同时影响三个世界，保留本站标注和已上传的瓦片。
        </p>
        <t-alert v-if="source === 'local' && missing.length" theme="warning">
          {{ missing.join('、') }}尚未上传瓦片，使用本地地形时这些区域只显示网格和标注。
        </t-alert>
        <div class="cms-panel__actions">
          <t-button :loading="saving" :disabled="busy || source === data.source" @click="save">保存来源</t-button>
        </div>
      </section>
      <section class="cms-panel">
        <h2 class="cms-panel__title">本地瓦片</h2>
        <t-radio-group v-model="world" :disabled="busy" variant="default-filled" @change="clearFiles">
          <t-radio-button v-for="option in worldOptions" :key="option.value" :value="option.value">{{
            option.label
          }}</t-radio-button>
        </t-radio-group>
        <p class="help">
          选择 1024 × 1024 的 PNG、WebP 或 JPEG，单张最多 10
          MB。坐标取瓦片左上角，每像素对应一个方块。批量上传时文件名须包含坐标，例如 x-512_z-512.png。
        </p>
        <div class="button-row">
          <t-upload
            multiple
            accept="image/png,image/webp,image/jpeg"
            :disabled="busy"
            :auto-upload="false"
            :before-all-files-upload="() => false"
            @select-change="pick"
          >
            <t-button variant="outline" :disabled="busy"
              ><template #icon><t-icon name="folder-open" /></template>选择图片</t-button
            >
          </t-upload>
          <span v-if="files.length" class="filename">{{
            files.length === 1 ? files[0]?.file.name : '已选择 ' + files.length + ' 张瓦片'
          }}</span>
        </div>
        <form v-if="files.length" class="button-row mt-4" @submit.prevent="upload">
          <template v-if="files.length === 1">
            <label class="cms-field"
              >X 坐标<t-input-number v-model="files[0]!.x" theme="normal" :disabled="busy"
            /></label>
            <label class="cms-field"
              >Z 坐标<t-input-number v-model="files[0]!.z" theme="normal" :disabled="busy"
            /></label>
          </template>
          <t-button type="submit" :loading="uploading" :disabled="busy">{{
            uploading ? '正在上传 ' + (completed + 1) + ' / ' + files.length : '上传瓦片'
          }}</t-button>
          <t-button variant="text" :disabled="busy" @click="clearFiles">取消</t-button>
        </form>
        <t-alert v-if="issue" class="mt-4" theme="error">{{ issue }}</t-alert>
        <t-divider />
        <h3 class="cms-panel__title">{{ worldNames[world] }} · {{ tiles.length }} 张瓦片</h3>
        <t-empty v-if="!tiles.length" size="small" description="此世界还没有本地瓦片" />
        <div v-else class="tile-list">
          <div v-for="tile in tiles" :key="tile.id" class="tile-row">
            <span>X {{ tile.x }}　Z {{ tile.z }}</span>
            <div class="cms-list__actions">
              <NuxtLink
                v-if="data.source === 'local'"
                class="inline-link"
                target="_blank"
                :to="{ path: '/map', query: { world, x: tile.x + tileSize / 2, z: tile.z + tileSize / 2 } }"
                >定位</NuxtLink
              >
              <t-button size="small" variant="text" theme="danger" :disabled="busy" @click="remove(tile)"
                >删除</t-button
              >
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import {
  worldNames,
  worlds,
  worldOptions,
  coordinateLimit,
  tileSize,
  tileMaxBytes,
  type TerrainSource,
  type Coords,
  type World
} from '#shared/world'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '世界地图管理' })
const { data, error, refresh } = await useFetch('/api/admin/map', { key: 'admin-map' })
const source = ref<TerrainSource>('public')
watch(
  () => data.value?.source,
  config => {
    if (config) source.value = config
  },
  { immediate: true }
)
const world = ref<World>('overworld')
const tiles = computed(() => data.value?.tiles.filter(tile => tile.world === world.value) || [])
const missing = computed(() =>
  worlds.filter(name => !data.value?.tiles.some(tile => tile.world === name)).map(name => worldNames[name])
)
const files = ref<(Coords & { file: File })[]>([])
const issue = ref('')
const saving = ref(false)
const uploading = ref(false)
const completed = ref(0)
const deleting = ref(false)
const busy = computed(() => saving.value || uploading.value || deleting.value)
onBeforeRouteLeave(() => !busy.value)
async function save() {
  saving.value = true
  try {
    await $fetch('/api/admin/map', { method: 'PUT', body: { source: source.value } })
    await refresh()
    MessagePlugin.success('地形来源已保存')
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  } finally {
    saving.value = false
  }
}
function clearFiles() {
  files.value = []
  issue.value = ''
}
function pick(images: File[]) {
  clearFiles()
  const selected = []
  const seen = new Set<string>()
  for (const file of images) {
    const match = /x(-?\d+)_z(-?\d+)/i.exec(file.name)
    if (!match && images.length > 1) {
      issue.value = file.name + ' 缺少左上角坐标'
      return
    }
    if (!file.size || file.size > tileMaxBytes) {
      issue.value = file.name + ' 为空或超过 10 MB'
      return
    }
    const x = Number(match?.[1] ?? 0)
    const z = Number(match?.[2] ?? 0)
    const key = x + ',' + z
    if (seen.has(key)) {
      issue.value = file.name + ' 与其他图片坐标重复'
      return
    }
    seen.add(key)
    selected.push({ file, x, z })
  }
  files.value = selected
}
async function upload() {
  if (busy.value) return
  issue.value = ''
  if (files.value.some(({ x, z }) => ![x, z].every(n => Number.isSafeInteger(n) && Math.abs(n) <= coordinateLimit))) {
    issue.value = '请输入有效的整数坐标'
    return
  }
  const existing = new Map(tiles.value.map(t => [t.x + ',' + t.z, t.id]))
  const plan = files.value.map(item => ({ ...item, replace: existing.get(item.x + ',' + item.z) }))
  const duplicates = plan.filter(item => item.replace).length
  if (
    duplicates &&
    !(await confirmAction(
      '替换已有瓦片',
      worldNames[world.value] + '有 ' + duplicates + ' 张坐标相同的瓦片，确定覆盖？',
      '替换'
    ))
  )
    return
  uploading.value = true
  completed.value = 0
  try {
    for (const { file, x, z, replace } of plan) {
      const body = new FormData()
      body.set('file', file)
      await $fetch('/api/admin/map/tiles', { method: 'POST', query: { world: world.value, x, z, replace }, body })
      completed.value++
    }
    MessagePlugin.success('已上传 ' + completed.value + ' 张瓦片')
    clearFiles()
  } catch (cause) {
    files.value = files.value.slice(completed.value)
    issue.value = files.value[0]?.file.name + ' 上传失败。' + apiErrorMessage(cause)
  } finally {
    await refresh()
    uploading.value = false
  }
}
async function remove(tile: Coords & { id: string }) {
  if (
    !(await confirmAction(
      '删除瓦片',
      '确定删除' + worldNames[world.value] + '中 X ' + tile.x + '、Z ' + tile.z + ' 的瓦片？',
      '删除'
    ))
  )
    return
  deleting.value = true
  try {
    await $fetch('/api/admin/map/tiles/' + tile.id, { method: 'DELETE' })
    await refresh()
    MessagePlugin.success('已删除瓦片')
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  } finally {
    deleting.value = false
  }
}
</script>
<style scoped>
.help {
  color: var(--td-text-color-secondary);
  line-height: 1.75;
}
.filename {
  overflow-wrap: anywhere;
}
form.button-row {
  align-items: flex-end;
}
.cms-field {
  width: min(132px, 45%);
}
.cms-field :deep(.t-input-number) {
  width: 100%;
}
.tile-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
  gap: 0 32px;
  max-height: 480px;
  overflow: auto;
}
.tile-row {
  display: flex;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--td-component-border);
  padding: 10px 0;
  font-variant-numeric: tabular-nums;
}
</style>
