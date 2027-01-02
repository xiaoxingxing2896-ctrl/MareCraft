<template>
  <t-dialog
    v-model:visible="visible"
    :header="image ? '插入图片' : '编辑链接'"
    width="min(440px,94vw)"
    :confirm-btn="file ? '上传并插入' : '应用'"
    :confirm-loading="busy"
    :cancel-btn="{ disabled: busy }"
    :close-btn="!busy"
    :close-on-esc-keydown="!busy"
    :close-on-overlay-click="!file"
    @confirm="apply"
    @closed="file = undefined"
  >
    <form class="account-form" @submit.prevent="apply" @paste="paste">
      <label class="cms-field"
        >{{ image ? '图片描述' : '链接文字' }}
        <t-input v-model="label" :disabled="busy" :placeholder="image ? '图片替代文字' : '留空显示网址'" />
      </label>
      <div v-if="image" class="cms-field">
        <div v-if="file" class="selected-file">
          <img :src="preview" :alt="label" @error="invalidPreview" />
          <div class="file-row">
            <span :title="file.name">{{ file.name }}</span>
            <t-button size="small" variant="text" :disabled="busy" @click="clearFile">移除</t-button>
          </div>
        </div>
        <t-upload
          v-else
          theme="custom"
          draggable
          :accept="IMAGE_TYPES.join(',')"
          :auto-upload="false"
          :before-all-files-upload="() => false"
          @select-change="pick"
        >
          <template #dragContent="{ dragActive }">
            <t-button variant="text" theme="primary">
              <template #icon><t-icon name="image-add" /></template>
              {{ dragActive ? '松开选择图片' : '上传图片' }}
            </t-button>
          </template>
        </t-upload>
        <span class="cms-field__hint">{{
          file
            ? '发布 Wiki 后访客即可看到图片。未发布的图片保留 30 天。'
            : '可拖入或粘贴 JPEG、PNG 或 WebP 图片，单张不超过 10 MB。'
        }}</span>
      </div>
      <label v-if="!file" class="cms-field"
        >{{ image ? '或填写图片地址' : '链接地址' }}
        <t-input v-model="url" placeholder="https:// 或站内路径" />
      </label>
      <t-alert v-if="error" theme="error">{{ error }}</t-alert>
      <t-button v-if="editing" variant="text" theme="danger" @click="unlink">移除链接</t-button>
    </form>
  </t-dialog>
</template>

<script setup lang="ts">
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '#shared/images'

const emit = defineEmits<{ apply: [image: boolean, href: string, label: string]; unlink: [] }>()
const visible = ref(false)
const image = ref(false)
const editing = ref(false)
const label = ref('')
const url = ref('')
const error = ref('')
const busy = ref(false)
const file = shallowRef<File>()
const preview = ref('')

watchEffect(onCleanup => {
  if (!file.value) return
  const src = URL.createObjectURL(file.value)
  preview.value = src
  onCleanup(() => URL.revokeObjectURL(src))
})

function open(options: { image: boolean; label: string; href?: string; files?: FileList }) {
  image.value = options.image
  editing.value = !!options.href
  label.value = options.label
  url.value = options.href || ''
  clearFile()
  if (options.files) pick(Array.from(options.files))
  visible.value = true
}
defineExpose({ open })

function clearFile() {
  file.value = undefined
  error.value = ''
}
function invalidPreview() {
  clearFile()
  error.value = '无法读取图片，请重新选择'
}
function pick(files: File[]) {
  if (busy.value || !files.length) return
  clearFile()
  const item = files[0]!
  if (files.length > 1) error.value = '请一次选择一张图片'
  else if (!IMAGE_TYPES.includes(item.type) || !item.size) error.value = '请选择有效的 JPEG、PNG 或 WebP 图片'
  else if (item.size > IMAGE_MAX_BYTES) error.value = '每张图片最多 10 MB'
  else file.value = item
}
function paste(event: ClipboardEvent) {
  if (!image.value || !event.clipboardData?.files.length) return
  event.preventDefault()
  pick(Array.from(event.clipboardData.files))
}
async function apply() {
  if (busy.value) return
  let href = url.value.trim()
  if (file.value) {
    const body = new FormData()
    body.set('file', file.value)
    busy.value = true
    error.value = ''
    try {
      const uploaded = await $fetch('/api/admin/wiki/images', { method: 'POST', body })
      href = uploaded.url
    } catch (cause) {
      error.value = apiErrorMessage(cause, '图片上传失败，请重试')
      return
    } finally {
      busy.value = false
    }
  } else if (!/^(https?:\/\/[^/]|\/(?![\/\\])|#)/i.test(href) || /\s/.test(href)) {
    error.value = '请输入有效的网址、站内路径或页内锚点'
    return
  }
  emit('apply', image.value, href, label.value)
  visible.value = false
}
function unlink() {
  emit('unlink')
  visible.value = false
}
</script>

<style scoped>
.account-form :deep(.t-upload__dragger) {
  width: 100%;
  min-height: 84px;
  padding: 12px;
}
.selected-file {
  overflow: hidden;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-medium);
}
.selected-file img {
  display: block;
  width: 100%;
  height: min(180px, 28dvh);
  object-fit: contain;
  background: var(--td-bg-color-secondarycontainer);
}
.file-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
}
.file-row span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
