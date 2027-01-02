<template>
  <section class="editor">
    <PageHeader title="交通线路">
      <template #actions>
        <t-button variant="outline" :disabled="busy || !dirty" @click="restore">还原</t-button>
        <t-button theme="primary" :loading="busy" :disabled="!dirty" @click="publish">发布线路图</t-button>
      </template>
    </PageHeader>
    <div class="status button-row">
      <span>版本 {{ revision }} · {{ draft.lines.length }} 条线路 · {{ draft.nodes.length }} 个站点及岔路口</span>
      <t-tag variant="light" :theme="dirty ? 'warning' : 'success'">{{ dirty ? '草稿未发布' : '已发布' }}</t-tag>
      <TransitTutorial />
    </div>
    <t-alert v-if="error" theme="error" class="mb-4">{{ error }}</t-alert>
    <div :inert="busy">
      <div class="file-tools button-row">
        <t-button variant="outline" @click="openFrame">图名与画布</t-button>
        <t-button variant="outline" @click="openJson">编辑 JSON</t-button>
        <t-button variant="outline" @click="file?.click()">导入 JSON</t-button>
        <input ref="file" type="file" accept=".json,application/json" hidden @change="loadFile" />
        <t-button variant="outline" @click="exportData">导出 JSON</t-button>
        <t-button variant="outline" @click="saveImage('svg')">导出 SVG</t-button>
        <t-button variant="outline" @click="saveImage('png')">导出 PNG</t-button>
      </div>
      <div class="editor-workspace">
        <div class="preview">
          <TransitMap ref="chart" v-model:selection="selection" :map="draft" editable @move="move" @context="openMenu">
            <template #tools>
              <t-button size="small" variant="outline" :disabled="!past.length" @click="history(false)">撤销</t-button>
              <t-button size="small" variant="outline" :disabled="!future.length" @click="history(true)">重做</t-button>
            </template>
          </TransitMap>
          <p class="cms-field__hint">
            修改保存在此浏览器中，发布后所有访客可见。按 Del 删除所选站点，Ctrl+Z 撤销，Ctrl+Shift+Z 重做。
          </p>
        </div>
        <aside class="inspector" aria-label="线路与站点设置" @keydown.esc="selection = []">
          <template v-if="selection.length > 1">
            <div class="inspector-title">
              <strong>已选中 {{ selection.length }} 个站点</strong>
              <t-button size="small" variant="text" theme="primary" @click="selection = []">取消选择</t-button>
            </div>
            <p>拖动选中的站点可整体移动，按住 Ctrl 拖动可复制整组。</p>
            <t-button variant="outline" block @click="copy(selection[0]!)">
              <template #icon><t-icon name="copy" /></template>
              复制所选站点
            </t-button>
          </template>
          <template v-else-if="selected">
            <div class="inspector-title">
              <strong>{{ selected.name || selected.code || '站点' }}</strong>
              <t-button size="small" variant="text" theme="primary" @click="selection = []">返回线路</t-button>
            </div>
            <label>中文名<t-input v-model="selected.name" :maxlength="100" @blur="commit" /></label>
            <label>英文名<t-input v-model="selected.nameEn" :maxlength="100" @blur="commit" /></label>
            <div class="row">
              <label>编号<t-input v-model="selected.code" :maxlength="100" @blur="commit" /></label>
              <label>类型<t-select v-model="selected.kind" :options="kinds" @change="commit" /></label>
            </div>
            <div class="row">
              <label>X 坐标<t-input-number v-model="selected.x" :step="0.5" theme="normal" @blur="commit" /></label>
              <label>Y 坐标<t-input-number v-model="selected.y" :step="0.5" theme="normal" @blur="commit" /></label>
            </div>
            <div class="label-position">
              站名位置
              <t-radio-group
                v-model="side"
                role="radiogroup"
                aria-label="站名位置"
                variant="default-filled"
                @change="commit"
              >
                <t-radio-button value="top">上</t-radio-button>
                <t-radio-button value="bottom">下</t-radio-button>
                <t-radio-button value="left">左</t-radio-button>
                <t-radio-button value="right">右</t-radio-button>
              </t-radio-group>
            </div>
            <label
              >标签
              <t-tag-input v-model="selected.tags" :max="20" placeholder="输入后按回车" @change="commit" />
            </label>
            <label>描述<t-textarea v-model="selected.desc" :rows="2" :maxlength="1000" @blur="commit" /></label>
            <details>
              <summary>连接支线</summary>
              <label
                >线路
                <t-select v-model="branchLine" :options="lineOptions" />
              </label>
              <label
                >连接至
                <t-select v-model="target" filterable :options="nodeOptions" placeholder="请选择站点" />
              </label>
              <t-button variant="outline" :disabled="!target" @click="connect">添加支线</t-button>
            </details>
          </template>
          <template v-else>
            <strong>线路设置</strong>
            <p>点击站点编辑资料，拖动站点调整位置。选择线路可调整走向和站序。</p>
            <div v-for="line in draft.lines" :key="line.id" class="line-edit">
              <t-button variant="text" block @click="manager?.select(line.id)">
                <span class="line-title">
                  <span class="swatch" :style="{ backgroundColor: line.color }" />
                  {{ line.name }} {{ line.sub }}
                </span>
                <template #suffix><t-icon name="chevron-right" /></template>
              </t-button>
            </div>
          </template>
        </aside>
      </div>
      <TransitContextMenu
        v-if="menu"
        v-bind="menu"
        :can-paste="clipboard.length > 0"
        @close="menu = null"
        @add="add"
        @paste="paste"
        @copy="copy"
        @delete="remove([$event])"
      />
      <TransitLines ref="manager" :map="draft" @commit="commit" />
    </div>
    <ClientOnly>
      <t-dialog
        v-model:visible="frameOpen"
        header="图名与画布"
        width="min(460px, 94vw)"
        confirm-btn="应用到草稿"
        @confirm="applyFrame"
      >
        <div class="account-form">
          <label class="cms-field">地图标题<t-input v-model="mapTitle" :maxlength="100" /></label>
          <div class="row">
            <label
              v-for="(field, i) in ['左上角 X', '左上角 Y', '画布宽度', '画布高度']"
              :key="field"
              class="cms-field"
            >
              {{ field }}<t-input-number v-model="frame[i]!" theme="normal" />
            </label>
          </div>
          <t-alert v-if="frameError" theme="error">{{ frameError }}</t-alert>
        </div>
      </t-dialog>
      <t-dialog
        v-model:visible="jsonOpen"
        header="编辑线路数据"
        width="min(840px, 94vw)"
        confirm-btn="应用到草稿"
        :close-on-overlay-click="false"
        @confirm="applyJson"
      >
        <t-textarea v-model="json" class="json-field" :autosize="{ minRows: 8, maxRows: 20 }" aria-label="线路 JSON" />
        <t-alert v-if="jsonError" theme="error">{{ jsonError }}</t-alert>
      </t-dialog>
    </ClientOnly>
  </section>
</template>

<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import type { TransitPublication, Station } from '#shared/transit'
import { stationKinds, type Point } from '~/utils/transit-geometry'
import { downloadTransit, exportDiagram } from '~/utils/transit-export'

const props = defineProps<{ initial: TransitPublication }>()
const {
  revision,
  draft,
  selection,
  selectedId,
  selected,
  past,
  future,
  dirty,
  busy,
  error,
  baseline,
  commit,
  history,
  replace,
  add,
  clipboard,
  copy,
  paste,
  move,
  remove,
  publish
} = useTransitEditor(props.initial)
const menu = shallowRef<{ x: number; y: number; point: Point; stationId?: string } | null>(null)
function openMenu(event: MouseEvent, point: Point, stationId?: string) {
  menu.value = { x: event.clientX, y: event.clientY, point, stationId }
}
const manager = useTemplateRef('manager')
const chart = useTemplateRef('chart')
const mapTitle = ref('')
const frame = ref<number[]>([])
const frameOpen = ref(false)
const frameError = ref('')
function openFrame() {
  mapTitle.value = draft.value.meta.title
  frame.value = [...draft.value.meta.viewBox]
  frameError.value = ''
  frameOpen.value = true
}
function applyFrame() {
  try {
    replace({ ...draft.value, meta: { ...draft.value.meta, title: mapTitle.value, viewBox: frame.value } })
    frameOpen.value = false
    chart.value?.reset()
  } catch (cause) {
    frameError.value = (cause as Error).message
  }
}
const file = useTemplateRef('file')
const branchLine = ref(draft.value.lines[0]!.id)
const target = ref('')
const json = ref('')
const jsonOpen = ref(false)
const jsonError = ref('')
const side = computed<NonNullable<Station['label']>['side']>({
  get: () => selected.value?.label?.side ?? 'right',
  set(value) {
    if (selected.value) selected.value.label = { ...selected.value.label, side: value }
  }
})
watch(selectedId, () => {
  target.value = ''
  branchLine.value = draft.value.lines[0]?.id || ''
})
const kinds = Object.entries(stationKinds).map(([value, label]) => ({ value, label }))
const lineOptions = computed(() => draft.value.lines.map(l => ({ label: [l.name, l.sub].join(' '), value: l.id })))
const nodeOptions = computed(() =>
  draft.value.nodes
    .filter(n => n.id !== selectedId.value)
    .map(n => ({
      label: n.name || n.code || n.id,
      value: n.id
    }))
)
function connect() {
  if (!selected.value || !target.value) return
  draft.value.links.push({ line: branchLine.value, from: selectedId.value, to: target.value, style: 'branch' })
  target.value = ''
  commit()
  MessagePlugin.success('支线已添加')
}
async function restore() {
  if (await confirmAction('还原线路图', '将放弃草稿并恢复已发布的线路图。', '还原')) replace(JSON.parse(baseline.value))
}
function openJson() {
  json.value = JSON.stringify(draft.value, null, 2)
  jsonError.value = ''
  jsonOpen.value = true
}
function applyJson() {
  try {
    replace(JSON.parse(json.value))
    jsonOpen.value = false
    chart.value?.reset()
  } catch (cause) {
    jsonError.value = (cause as Error).message
  }
}
async function loadFile() {
  const input = file.value!
  const data = input.files?.[0]
  input.value = ''
  if (!data) return
  if (data.size > 1024 * 1024) return MessagePlugin.error('文件不能超过 1 MB')
  try {
    replace(JSON.parse(await data.text()))
    chart.value?.reset()
  } catch (cause) {
    MessagePlugin.error((cause as Error).message)
  }
}
function exportData() {
  downloadTransit(
    new Blob([JSON.stringify(draft.value, null, 2)], { type: 'application/json' }),
    'nether-map-data.json'
  )
}
async function saveImage(format: 'png' | 'svg') {
  try {
    if (chart.value?.svg) await exportDiagram(chart.value.svg, format)
  } catch {
    MessagePlugin.error('图片导出失败，请重试')
  }
}
</script>

<style scoped>
.status {
  color: var(--td-text-color-secondary);
  margin-bottom: 20px;
}
.file-tools {
  margin-bottom: 12px;
  gap: 6px;
}
summary {
  cursor: pointer;
}
.editor-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 286px;
  align-items: start;
  gap: 16px;
}
.preview .cms-field__hint {
  margin: 10px 0 0;
}
.inspector {
  min-width: 0;
  font-size: 13px;
  padding: 16px;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-border);
  border-radius: 14px;
  overflow-wrap: anywhere;
}
.inspector-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.inspector > label,
.inspector .row > label,
.inspector details > label,
.label-position {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  min-width: 0;
  margin: 8px 0;
  color: var(--td-text-color-secondary);
}
.inspector p {
  color: var(--td-text-color-secondary);
}
.label-position .t-radio-group {
  width: 100%;
  flex-wrap: nowrap;
}
.label-position :deep(.t-radio-button) {
  flex: 1;
  justify-content: center;
  padding-inline: 0;
  z-index: 1;
}
.label-position :deep(.t-radio-group__bg-block) {
  pointer-events: none;
}
.inspector :deep(.t-input-number) {
  width: 100%;
}
.swatch {
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 4px;
}
.inspector :deep(.t-input__wrap) {
  min-width: 0;
}
.row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.line-edit {
  margin-top: 6px;
}
.line-edit .t-button {
  justify-content: space-between;
}
.line-edit :deep(.t-button__text) {
  min-width: 0;
  overflow: hidden;
}
.line-title {
  display: flex;
  gap: 10px;
  align-items: center;
}
.swatch {
  flex: none;
}
.row :deep(.t-input-number) {
  width: 100%;
}
.json-field :deep(textarea) {
  max-height: 50dvh;
  font-family: monospace;
}
@media (max-width: 1060px) {
  .editor-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
