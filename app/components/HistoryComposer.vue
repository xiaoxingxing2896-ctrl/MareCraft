<template>
  <t-dialog
    :visible="visible"
    :header="post ? '编辑记录' : '写一篇记录'"
    width="min(640px, 94vw)"
    placement="center"
    :close-on-overlay-click="false"
    :close-on-esc-keydown="!busy"
    :close-btn="!busy"
    destroy-on-close
    @close="close"
  >
    <form id="history-form" class="post-form" @submit.prevent="submit">
      <label class="cms-field"
        >标题
        <t-input v-model="title" :disabled="busy" :maxlength="80" placeholder="为这段历程起个名字" aria-label="标题" />
      </label>
      <label class="cms-field"
        >正文
        <t-textarea
          v-model="body"
          :disabled="busy"
          :maxlength="5000"
          :autosize="{ minRows: 5, maxRows: 10 }"
          placeholder="记录这次建造、探索或遇到的伙伴…"
          aria-label="正文"
        />
      </label>
      <div class="cms-field">
        <div>图片 · {{ images.length }} / {{ HISTORY_MAX_FILES }}</div>
        <div v-if="images.length" class="previews">
          <div v-for="(item, i) in images" :key="item.url" class="preview">
            <img :src="item.url" :alt="item.name" />
            <t-button size="small" shape="circle" :disabled="busy" :aria-label="'移除 ' + item.name" @click="remove(i)">
              <template #icon><t-icon name="close" /></template>
            </t-button>
          </div>
        </div>
        <t-upload
          v-if="images.length < HISTORY_MAX_FILES"
          theme="custom"
          multiple
          draggable
          :disabled="busy"
          :accept="IMAGE_TYPES.join(',')"
          :auto-upload="false"
          :before-all-files-upload="() => false"
          @select-change="pick"
        >
          <template #dragContent>
            <t-button variant="text" theme="primary" :disabled="busy">
              <template #icon><t-icon name="image-add" /></template>选择或拖入图片
            </t-button>
          </template>
        </t-upload>
        <span class="cms-field__hint">JPEG、PNG 或 WebP，单张不超过 10 MB。保存后图片改动才会生效。</span>
      </div>
      <t-alert v-if="error" theme="error">{{ error }}</t-alert>
    </form>
    <template #footer>
      <t-button variant="outline" :disabled="busy" @click="close">取消</t-button>
      <t-button theme="primary" type="submit" form="history-form" :loading="busy">
        {{ progress || (post ? '保存修改' : '发布') }}
      </t-button>
    </template>
  </t-dialog>
</template>

<script setup lang="ts">
import { HISTORY_MAX_FILES, type HistoryPhoto, type HistoryPost } from '#shared/history'
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '#shared/images'

type Selection = { id?: string; name: string; url: string; file?: File }
const visible = defineModel<boolean>('visible', { required: true })
const props = defineProps<{ post?: HistoryPost }>()
const emit = defineEmits<{ saved: [post: HistoryPost] }>()
const title = ref('')
const body = ref('')
const images = ref<Selection[]>([])
const progress = ref('')
const busy = ref(false)
const error = ref('')

watch(visible, open => {
  if (!open) return
  title.value = props.post?.title || ''
  body.value = props.post?.body || ''
  error.value = ''
  images.value =
    props.post?.images.map(photo => ({
      id: photo.id,
      name: photo.name,
      url: '/api/history/images/' + photo.id + '?thumb=1'
    })) || []
})

function pick(files: File[]) {
  error.value = ''
  for (const file of files) {
    if (images.value.length >= HISTORY_MAX_FILES) {
      error.value = '每篇最多附加 12 张图片'
      break
    }
    if (!IMAGE_TYPES.includes(file.type) || file.size > IMAGE_MAX_BYTES || !file.size) {
      error.value = file.name + ' 不符合图片格式或大小要求'
      continue
    }
    images.value.push({ file, name: file.name, url: URL.createObjectURL(file) })
  }
}

function release(image: Selection, discard: boolean) {
  if (!image.file) return
  URL.revokeObjectURL(image.url)
  if (image.id && discard) void $fetch('/api/history/images/' + image.id, { method: 'DELETE' }).catch(() => {})
}
function remove(index: number) {
  const [item] = images.value.splice(index, 1)
  if (item) release(item, true)
}
function clear(discard: boolean) {
  images.value.forEach(item => release(item, discard))
  images.value = []
}
function close() {
  if (busy.value) return
  visible.value = false
  clear(true)
}
onBeforeUnmount(() => clear(!busy.value))
onBeforeRouteLeave(() => !busy.value)

async function submit() {
  if (busy.value) return
  if (!title.value.trim()) {
    error.value = '请填写标题'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const pending = images.value.filter(item => !item.id)
    for (const [i, item] of pending.entries()) {
      progress.value = '上传图片 ' + (i + 1) + ' / ' + pending.length
      const data = new FormData()
      data.set('file', item.file!)
      const result = await $fetch<HistoryPhoto>('/api/history/images', { method: 'POST', body: data })
      item.id = result.id
    }
    progress.value = ''
    const post = props.post
    const saved = await $fetch<HistoryPost>(post ? '/api/history/' + post.id : '/api/history', {
      method: post ? 'PUT' : 'POST',
      body: {
        title: title.value,
        body: body.value,
        images: images.value.map(item => item.id),
        revision: post?.revision
      }
    })
    clear(false)
    visible.value = false
    emit('saved', saved)
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    progress.value = ''
    busy.value = false
  }
}
</script>

<style scoped>
.post-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  color: var(--td-text-color-primary);
  padding: 2px;
}
.post-form :deep(.t-upload__dragger) {
  width: 100%;
  min-height: 82px;
  padding: 12px;
}
.previews {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(86px, 1fr));
  gap: 8px;
}
.preview {
  position: relative;
  aspect-ratio: 1;
}
.preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: var(--td-radius-medium);
}
.preview .t-button {
  position: absolute;
  top: 4px;
  right: 4px;
}
</style>
