<template>
  <t-card v-if="line" ref="container" class="line-manager" title="线路与站序">
    <template #actions>
      <t-button theme="primary" variant="outline" @click="open('line')">
        <template #icon><t-icon name="add" /></template>新增线路
      </t-button>
    </template>
    <div class="line-layout">
      <div class="line-fields">
        <label class="cms-field"
          >选择线路
          <t-select v-model="lineId" :options="lineOptions" filterable />
        </label>
        <div class="pair">
          <label class="cms-field">线路名称<t-input v-model="line.name" :maxlength="100" @blur="commit" /></label>
          <label class="cms-field">副标题<t-input v-model="line.sub" :maxlength="100" @blur="commit" /></label>
          <label class="cms-field"
            >线路颜色
            <t-color-picker v-model="line.color" format="HEX" :color-modes="['monochrome']" @change="commit" />
          </label>
          <label class="cms-field"
            >线宽
            <t-input-number v-model="line.width" theme="normal" :min="0.5" :max="40" :step="0.5" @blur="commit" />
          </label>
        </div>
        <label class="cms-field"
          >线路徽标
          <t-input v-model="line.no" placeholder="默认使用线路名称中的数字" :maxlength="8" @blur="commit" />
        </label>
        <div class="pair">
          <label class="cms-field"
            >徽标 X
            <t-input-number v-model="line.badge[0]" theme="normal" @blur="commit" />
          </label>
          <label class="cms-field"
            >徽标 Y
            <t-input-number v-model="line.badge[1]" theme="normal" @blur="commit" />
          </label>
        </div>
        <div>
          <t-button theme="danger" variant="outline" :disabled="map.lines.length < 2" @click="deleteLine"
            >删除线路</t-button
          >
        </div>
      </div>
      <div class="stops">
        <t-tabs v-model="tab">
          <t-tab-panel value="route" :label="'主线区段 · ' + routes.length" />
          <t-tab-panel value="link" :label="'支线 · ' + links.length" />
        </t-tabs>
        <template v-if="tab === 'route'">
          <div class="section-tools">
            <t-select v-if="route" v-model="routeIndex" aria-label="选择区段" :options="routeOptions" />
            <t-button variant="outline" @click="open('route')">新增区段</t-button>
            <t-button v-if="route" theme="danger" variant="text" @click="deleteRoute">删除区段</t-button>
          </div>
          <template v-if="route">
            <div class="stop-list">
              <div v-for="(point, i) in route.via" :key="i" class="stop">
                <span class="number" :style="{ borderColor: line.color }">{{ i + 1 }}</span>
                <TransitEndpoint
                  v-model="route.via[i]!"
                  :label="'第 ' + (i + 1) + ' 个途经点'"
                  :options="options"
                  @commit="commit"
                />
                <div class="controls">
                  <t-button
                    variant="text"
                    shape="square"
                    :disabled="!i"
                    title="上移"
                    aria-label="上移"
                    @click="shift(i, -1)"
                  >
                    <template #icon><t-icon name="arrow-up" /></template>
                  </t-button>
                  <t-button
                    variant="text"
                    shape="square"
                    :disabled="i === route.via.length - 1"
                    title="下移"
                    aria-label="下移"
                    @click="shift(i, 1)"
                  >
                    <template #icon><t-icon name="arrow-down" /></template>
                  </t-button>
                  <t-button
                    theme="danger"
                    variant="text"
                    shape="square"
                    :disabled="route.via.length <= 2"
                    title="移出区段"
                    aria-label="移出区段"
                    @click="removeStop(i)"
                  >
                    <template #icon><t-icon name="close" /></template>
                  </t-button>
                </div>
              </div>
            </div>
            <div class="section-tools">
              <t-select v-model="nextStop" placeholder="搜索站点或岔路口" filterable :options="options" />
              <t-button variant="outline" :disabled="!nextStop" @click="append(false)">追加站点</t-button>
              <t-button variant="outline" @click="append(true)">追加拐点</t-button>
            </div>
            <span class="cms-field__hint">按上方顺序连线。数字坐标表示拐点，可用箭头调整顺序。</span>
          </template>
          <t-empty v-else description="请先添加一个区段" />
        </template>
        <template v-else>
          <div class="section-tools">
            <t-button variant="outline" @click="open('link')">新增支线</t-button>
          </div>
          <div v-if="links.length" class="stop-list">
            <div v-for="(link, i) in links" :key="i" class="branch">
              <TransitEndpoint v-model="link.from" :label="'支线起点 ' + (i + 1)" :options="options" @commit="commit" />
              <t-icon name="arrow-right" />
              <TransitEndpoint v-model="link.to" :label="'支线终点 ' + (i + 1)" :options="options" @commit="commit" />
              <t-select v-model="link.style" aria-label="支线样式" :options="styles" @change="commit" />
              <t-button theme="danger" variant="text" shape="square" aria-label="删除支线" @click="deleteLink(link)">
                <template #icon><t-icon name="delete" /></template>
              </t-button>
            </div>
          </div>
          <t-empty v-else description="当前线路没有支线" />
        </template>
      </div>
    </div>
    <ClientOnly>
      <t-dialog
        v-model:visible="adding"
        :header="titles[mode]"
        width="min(450px, 94vw)"
        confirm-btn="添加"
        @confirm="create"
      >
        <div class="line-fields">
          <template v-if="mode === 'line'">
            <label class="cms-field"
              >线路名称<t-input v-model="name" placeholder="例如 9 号线" :maxlength="100"
            /></label>
            <label class="cms-field"
              >线路颜色<t-color-picker v-model="color" format="HEX" :color-modes="['monochrome']"
            /></label>
          </template>
          <label class="cms-field"
            >起点<t-select v-model="start" filterable :options="options" placeholder="选择起点"
          /></label>
          <label class="cms-field"
            >终点<t-select v-model="end" filterable :options="options" placeholder="选择终点"
          /></label>
          <label v-if="mode === 'link'" class="cms-field">支线样式<t-select v-model="style" :options="styles" /></label>
          <t-alert v-if="formError" theme="error">{{ formError }}</t-alert>
        </div>
      </t-dialog>
    </ClientOnly>
  </t-card>
</template>

<script setup lang="ts">
import type { TransitMapData } from '#shared/transit'

const props = defineProps<{ map: TransitMapData }>()
const emit = defineEmits<{ commit: [] }>()
const commit = () => emit('commit')
const container = useTemplateRef('container')
const lineId = ref(props.map.lines[0]!.id)
const line = computed(() => props.map.lines.find(item => item.id === lineId.value))
const lineOptions = computed(() => props.map.lines.map(l => ({ label: [l.name, l.sub].join(' '), value: l.id })))
const routes = computed(() => props.map.routes.filter(r => r.line === lineId.value))
const links = computed(() => props.map.links.filter(l => l.line === lineId.value))
const routeIndex = ref(0)
const route = computed(() => routes.value[routeIndex.value])
const routeOptions = computed(() =>
  routes.value.map((r, i) => ({ label: `区段 ${i + 1} · ${r.via.length} 个途经点`, value: i }))
)
const options = computed(() =>
  props.map.nodes.map(n => ({ label: [n.name || n.code, n.nameEn].filter(Boolean).join(' · ') || n.id, value: n.id }))
)
const nextStop = ref('')
const tab = ref('route')
const adding = ref(false)
const titles = { line: '新增线路', route: '新增区段', link: '新增支线' }
const styles = [
  { label: '双线', value: 'branch' },
  { label: '虚线', value: 'dashed' }
]
const mode = ref<keyof typeof titles>('line')
const name = ref('')
const start = ref('')
const end = ref('')
const color = ref('#2563eb')
const style = ref<'dashed' | 'branch'>('branch')
const formError = ref('')

watchEffect(() => {
  if (!line.value) lineId.value = props.map.lines[0]!.id
  if (routeIndex.value >= routes.value.length) routeIndex.value = 0
  if (nextStop.value && !props.map.nodes.some(n => n.id === nextStop.value)) nextStop.value = ''
})
watch(
  lineId,
  () => {
    routeIndex.value = 0
    nextStop.value = ''
  },
  { flush: 'sync' }
)

function select(id: string) {
  lineId.value = id
  container.value?.$el.scrollIntoView({ block: 'start' })
}
defineExpose({ select })

function open(type: keyof typeof titles) {
  mode.value = type
  name.value = start.value = end.value = formError.value = ''
  style.value = 'branch'
  adding.value = true
}
function create() {
  if (mode.value === 'line' && !name.value.trim()) {
    formError.value = '请填写线路名称'
    return
  }
  if (!start.value || !end.value || start.value === end.value) {
    formError.value = '请选择两个不同的站点'
    return
  }
  const map = props.map
  if (mode.value === 'line') {
    const id = 'line_' + Date.now().toString(36)
    const node = map.nodes.find(n => n.id === start.value)!
    map.lines.push({ id, name: name.value.trim(), color: color.value, width: 6.5, badge: [node.x + 12, node.y + 12] })
    lineId.value = id
  }
  if (mode.value === 'link') {
    map.links.push({ line: lineId.value, from: start.value, to: end.value, style: style.value })
    tab.value = 'link'
  } else {
    map.routes.push({ line: lineId.value, via: [start.value, end.value] })
    routeIndex.value = routes.value.length - 1
    tab.value = 'route'
  }
  adding.value = false
  commit()
}
function append(bend: boolean) {
  if (!route.value) return
  const points = route.value.via
  const last = points[points.length - 1]!
  if (bend) {
    const node = typeof last === 'string' ? props.map.nodes.find(n => n.id === last) : undefined
    const [x, y] = typeof last === 'string' ? [node!.x, node!.y] : last
    points.push([x + 25, y])
  } else if (nextStop.value) {
    points.push(nextStop.value)
    nextStop.value = ''
  }
  commit()
}
function removeStop(index: number) {
  if (!route.value || route.value.via.length <= 2) return
  route.value.via.splice(index, 1)
  commit()
}
function shift(index: number, offset: number) {
  const points = route.value!.via
  const [moved] = points.splice(index, 1)
  points.splice(index + offset, 0, moved!)
  commit()
}
async function deleteLine() {
  if (!line.value || props.map.lines.length < 2) return
  if (!(await confirmAction('删除线路', `将删除“${line.value.name}”和所属区段、支线。站点仍会保留。`, '删除'))) return
  const map = props.map
  const id = lineId.value
  map.routes = map.routes.filter(r => r.line !== id)
  map.links = map.links.filter(l => l.line !== id)
  map.lines = map.lines.filter(l => l.id !== id)
  lineId.value = map.lines[0]!.id
  commit()
}
async function deleteRoute() {
  if (!route.value || !(await confirmAction('删除区段', '该区段的途经点将从线路移除，站点仍会保留。', '删除'))) return
  props.map.routes.splice(props.map.routes.indexOf(route.value), 1)
  routeIndex.value = 0
  commit()
}
function deleteLink(link: TransitMapData['links'][number]) {
  props.map.links.splice(props.map.links.indexOf(link), 1)
  commit()
}
</script>

<style scoped>
.line-manager {
  scroll-margin-top: calc(var(--site-header-height) + 16px);
  margin-top: 22px;
}
.line-layout {
  display: grid;
  grid-template-columns: minmax(250px, 32%) minmax(0, 1fr);
  gap: 28px;
}
.line-fields {
  display: grid;
  gap: 14px;
  align-content: start;
  min-width: 0;
}
.line-fields :deep(.t-input-number),
.line-fields :deep(.t-color-picker__trigger),
.line-fields :deep(.t-input) {
  width: 100%;
  min-width: 0;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.stops {
  min-width: 0;
}
.section-tools,
.controls {
  display: flex;
  align-items: center;
}
.section-tools {
  gap: 8px;
  flex-wrap: wrap;
  margin: 14px 0;
}
.section-tools :deep(.t-select__wrap) {
  flex: 1 1 160px;
  min-width: 130px;
}
.stop-list {
  max-height: 420px;
  overflow-y: auto;
  padding-right: 4px;
}
.stop,
.branch {
  display: grid;
  gap: 8px;
  align-items: center;
  padding: 5px 0;
}
.stop {
  grid-template-columns: 26px minmax(0, 1fr) auto;
}
.number {
  border-left: 3px solid;
  padding-left: 6px;
  font-size: 12px;
}
.branch {
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) 82px auto;
}
@media (max-width: 1110px) {
  .line-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 600px) {
  .branch {
    grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1fr);
    border-bottom: 1px solid var(--td-component-border);
    padding-block: 10px;
  }
  .branch .t-button {
    grid-column: 3;
    justify-self: end;
  }
  .stop {
    gap: 4px;
    grid-template-columns: 20px minmax(0, 1fr) auto;
  }
  .controls .t-button {
    width: 26px;
  }
}
</style>
