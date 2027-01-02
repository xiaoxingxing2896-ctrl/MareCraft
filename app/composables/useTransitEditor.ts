import { MessagePlugin } from 'tdesign-vue-next'
import { parseTransitMap, type Station, type TransitMapData, type TransitPublication } from '#shared/transit'
import { translateStation, type Point, type StationDrag } from '~/utils/transit-geometry'

export function useTransitEditor(initial: TransitPublication) {
  const { user } = useAuth()
  const revision = ref(initial.revision)
  const baseline = ref(JSON.stringify(initial.map))
  const draft = ref<TransitMapData>(JSON.parse(baseline.value))
  const snapshot = ref(baseline.value)
  const selection = shallowRef<string[]>([])
  const selectedId = computed(() => (selection.value.length === 1 ? selection.value[0]! : ''))
  const selected = computed(() => draft.value.nodes.find(n => n.id === selectedId.value))
  const past = ref<string[]>([])
  const future = ref<string[]>([])
  const dirty = computed(() => JSON.stringify(draft.value) !== baseline.value)
  const storageKey = 'marecraft:transit:' + user.value?.id
  const busy = ref(false)
  const error = ref('')
  const clipboard = shallowRef<Station[]>([])

  function saveLocally() {
    try {
      if (dirty.value) localStorage.setItem(storageKey, JSON.stringify({ revision: revision.value, map: draft.value }))
      else localStorage.removeItem(storageKey)
    } catch {
      error.value = '浏览器无法保存本地草稿，请导出 JSON 备份'
    }
  }

  function commit() {
    const next = JSON.stringify(draft.value)
    if (next === snapshot.value) return
    past.value.push(snapshot.value)
    if (past.value.length > 60) past.value.shift()
    snapshot.value = next
    future.value = []
    error.value = ''
    saveLocally()
  }
  function history(redo: boolean) {
    const stack = redo ? future : past
    const next = stack.value.pop()
    if (!next) return
    const opposite = redo ? past : future
    opposite.value.push(snapshot.value)
    snapshot.value = next
    draft.value = JSON.parse(next)
    const existing = new Set(draft.value.nodes.map(n => n.id))
    selection.value = selection.value.filter(id => existing.has(id))
    saveLocally()
  }
  function replace(value: unknown) {
    draft.value = parseTransitMap(value)
    selection.value = []
    commit()
  }

  function insert(stations: Omit<Station, 'id'>[]) {
    if (!stations.length) return
    const nodes = draft.value.nodes
    if (nodes.length + stations.length > 1000) return MessagePlugin.warning('添加后将超过 1000 个站点的上限')
    const existing = new Set(nodes.map(node => node.id))
    let index = Date.now()
    const copies = stations.map(node => {
      let id: string
      do {
        id = 'n_' + (index++).toString(36)
      } while (existing.has(id))
      return { ...structuredClone(toRaw(node)), id }
    })
    nodes.push(...copies)
    selection.value = copies.map(n => n.id)
    commit()
  }
  function add(point: Point) {
    insert([
      {
        kind: 'station',
        name: '新站点',
        nameEn: 'New Station',
        x: Math.round(point.x),
        y: Math.round(point.y),
        label: { side: 'right' }
      }
    ])
  }
  function copy(id: string) {
    const ids = new Set(selection.value.includes(id) ? selection.value : [id])
    const anchor = draft.value.nodes.find(node => node.id === id)
    if (!anchor) return
    // Keep the clicked station as the paste anchor and the others at their original offsets.
    const others = draft.value.nodes.filter(node => node.id !== id && ids.has(node.id))
    clipboard.value = [anchor, ...others].map(node => structuredClone(toRaw(node)))
    MessagePlugin.success(ids.size === 1 ? '已复制站点' : '已复制 ' + ids.size + ' 个站点')
  }
  function paste(point: Point) {
    const anchor = clipboard.value[0]
    if (!anchor) return
    const dx = Math.round(point.x) - anchor.x
    const dy = Math.round(point.y) - anchor.y
    insert(clipboard.value.map(node => translateStation(node, dx, dy)))
  }
  function move({ ids, dx, dy, copy }: StationDrag) {
    if (!dx && !dy) return
    const nodes = draft.value.nodes.filter(node => ids.has(node.id))
    if (copy) {
      insert(nodes.map(node => translateStation(toRaw(node), dx, dy)))
      return
    }
    for (const node of nodes) {
      node.x += dx
      node.y += dy
    }
    selection.value = [...ids]
    commit()
  }
  let confirmingRemoval = false
  async function remove(ids: string[]) {
    if (busy.value || confirmingRemoval) return
    const map = draft.value
    const targets = new Set(ids)
    const nodes = map.nodes.filter(n => targets.has(n.id))
    const first = nodes[0]
    if (!first) return
    if (nodes.length === map.nodes.length) return MessagePlugin.warning('请至少保留一个站点')
    const subject = nodes.length === 1 ? `“${first.name || first.code || first.id}”` : `选中的 ${nodes.length} 个站点`
    confirmingRemoval = true
    try {
      if (!(await confirmAction('删除站点', `将删除${subject}及相关支线。少于两个途经点的区段也会移除。`, '删除')))
        return
    } finally {
      confirmingRemoval = false
    }
    if (draft.value !== map) return
    const keep = (stop: string | [number, number]) => typeof stop !== 'string' || !targets.has(stop)
    map.nodes = map.nodes.filter(n => keep(n.id))
    for (const route of map.routes) route.via = route.via.filter(keep)
    map.routes = map.routes.filter(route => route.via.length > 1)
    map.links = map.links.filter(link => keep(link.from) && keep(link.to))
    selection.value = selection.value.filter(keep)
    commit()
  }

  async function publish() {
    if (busy.value || !dirty.value) return
    busy.value = true
    error.value = ''
    try {
      const map = parseTransitMap(draft.value)
      const result = await $fetch<TransitPublication>('/api/admin/transit', {
        method: 'PUT',
        body: { map, revision: revision.value }
      })
      revision.value = result.revision
      baseline.value = snapshot.value = JSON.stringify(result.map)
      draft.value = result.map
      saveLocally()
      MessagePlugin.success('交通线路已发布')
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    } finally {
      busy.value = false
    }
  }
  function shortcut(event: KeyboardEvent) {
    if (busy.value || confirmingRemoval || event.defaultPrevented || event.isComposing) return
    const undoRedo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z'
    const del = event.key === 'Delete' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
    if (!undoRedo && !(del && selection.value.length && !event.repeat)) return
    if (
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"]')
    )
      return
    if (document.querySelector('.diagram .dragging, .transit-context, .admin-backdrop')) return
    if ([...document.querySelectorAll('.t-dialog')].some(dialog => dialog.getClientRects().length)) return
    event.preventDefault()
    if (del) void remove(selection.value)
    else history(event.shiftKey)
  }
  onMounted(() => {
    window.addEventListener('keydown', shortcut)
    try {
      const saved = localStorage.getItem(storageKey)
      if (!saved) return
      const record = JSON.parse(saved)
      if (record.revision === revision.value) {
        replace(record.map)
        MessagePlugin.info('已恢复本地草稿')
      } else {
        error.value = '本地草稿对应旧版本，当前显示最新发布内容。'
      }
    } catch {
      error.value = '本地草稿不可用，当前显示最新发布内容。'
    }
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', shortcut))
  onBeforeRouteLeave(
    () =>
      !busy.value && (!dirty.value || confirmAction('离开编辑器', '当前修改尚未发布，离开后可在本机恢复草稿。', '离开'))
  )
  return {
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
  }
}
