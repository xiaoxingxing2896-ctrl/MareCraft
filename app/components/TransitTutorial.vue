<template>
  <t-button size="small" theme="primary" variant="text" aria-haspopup="dialog" @click="open">
    <template #icon><t-icon name="play-circle" /></template>
    操作教程
  </t-button>
  <ClientOnly>
    <t-dialog
      v-model:visible="visible"
      header="交通线路编辑教程"
      dialog-class-name="transit-tutorial"
      placement="center"
      width="min(512px, 94vw)"
      destroy-on-close
      lazy
      @before-open="remember"
    >
      <TransitTutorialDemo
        :key="step"
        :mode="lessons[step]!.mode"
        :paused="paused || !visible"
        @complete="step = (step + 1) % lessons.length"
      />
      <button
        v-for="(lesson, index) in lessons"
        :key="lesson.title"
        type="button"
        class="lesson"
        :aria-pressed="step === index"
        @click="step = index"
      >
        <span class="number">{{ index + 1 }}</span>
        <span>
          <strong>{{ lesson.title }}</strong>
          {{ lesson.text }}
        </span>
      </button>
      <template #footer>
        <AdminDialogFooter>
          <template #leading>
            <t-button variant="text" @click="paused = !paused">
              <template #icon><t-icon :name="paused ? 'play-circle' : 'pause-circle'" /></template>
              {{ paused ? '播放演示' : '暂停演示' }}
            </t-button>
          </template>
          <t-button theme="primary" @click="visible = false">知道了</t-button>
        </AdminDialogFooter>
      </template>
    </t-dialog>
  </ClientOnly>
</template>

<script setup lang="ts">
const lessons = [
  {
    mode: 'menu',
    title: '右键菜单',
    text: '右键站点可复制或删除，右键空白处可新建或粘贴。手机上请长按。'
  },
  {
    mode: 'align',
    title: 'Shift 对齐',
    text: '按住 Shift 拖动站点，看到水平或垂直对齐虚线时松开鼠标。'
  },
  {
    mode: 'select',
    title: 'Ctrl 框选',
    text: '按住 Ctrl 拖动框选。拖动选中站点可整体移动，按住 Ctrl 再拖可复制整组。'
  }
] as const
const { user } = useAuth()
const storageKey = 'marecraft:transit-tutorial:' + user.value?.id
const seen = useState(storageKey, () => false)
const visible = ref(false)
const step = ref(0)
const paused = ref(false)

function open() {
  step.value = 0
  paused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  visible.value = true
}
function remember() {
  seen.value = true
  try {
    localStorage.setItem(storageKey, '1')
  } catch {
    // The in-memory flag still covers navigation when storage is unavailable.
  }
}
onMounted(async () => {
  if (seen.value) return
  try {
    if (localStorage.getItem(storageKey)) return
  } catch {
    // Show the tutorial once for this visit.
  }
  // Let the client-only dialog mount before changing its visibility.
  await nextTick()
  open()
})
</script>

<style scoped>
.lesson {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  margin-top: 16px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-medium);
  text-align: left;
  cursor: pointer;
}
.number {
  flex: none;
  width: 22px;
  line-height: 22px;
  text-align: center;
  border-radius: 50%;
  font-size: 12px;
  background: var(--td-bg-color-component);
}
.lesson strong {
  display: block;
  margin-bottom: 4px;
  color: var(--td-text-color-primary);
  font: var(--td-font-title-small);
}
.lesson:hover strong,
.lesson[aria-pressed='true'] strong {
  color: var(--td-brand-color);
}
.lesson[aria-pressed='true'] .number {
  color: var(--td-text-color-anti);
  background: var(--td-brand-color);
}
:global(.transit-tutorial .t-dialog__body) {
  padding-bottom: 6px;
}
@media (max-height: 660px) {
  :global(.t-dialog__ctx .t-dialog.transit-tutorial) {
    max-height: calc(100dvh - 48px);
  }
  :global(.t-dialog__ctx .transit-tutorial .t-dialog__header),
  :global(.t-dialog__ctx .transit-tutorial .t-dialog__footer) {
    padding-block: 12px;
  }
  .lesson {
    margin-top: 8px;
  }
}
</style>
