import { MessagePlugin } from 'tdesign-vue-next'
import { parseWiki, type WikiContent, type WikiPublication } from '#shared/wiki'

export function useWikiEditor(initial: WikiPublication) {
  const { user } = useAuth()
  const storageKey = 'marecraft:wiki:' + user.value?.id
  const publication = shallowRef(initial)
  const baseline = computed(() => JSON.stringify(publication.value.wiki))
  const draft = ref<WikiContent>(JSON.parse(baseline.value))
  const snapshot = computed(() => JSON.stringify(draft.value))
  const dirty = computed(() => snapshot.value !== baseline.value)
  const busy = ref(false)
  const error = ref('')
  const storageError = ref('')

  onMounted(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved.revision === publication.value.revision) {
          draft.value = saved.wiki
          MessagePlugin.info('已恢复本地草稿')
        } else {
          storageError.value = '本机草稿对应旧版本，当前显示最新发布内容。'
        }
      }
    } catch {
      storageError.value = '无法读取本地草稿'
    }
    watch([snapshot, publication], () => {
      try {
        if (!dirty.value) localStorage.removeItem(storageKey)
        else
          localStorage.setItem(storageKey, JSON.stringify({ revision: publication.value.revision, wiki: draft.value }))
        storageError.value = ''
      } catch {
        storageError.value = '浏览器无法保存本地草稿，请在离开前备份修改。'
      }
    })
  })

  const pages = computed(() => draft.value.groups.flatMap(group => group.pages))
  function clearMissingLinks() {
    const existing = new Set(pages.value.map(page => page.path))
    const wiki = draft.value
    if (!existing.has(wiki.reportPath)) wiki.reportPath = ''
    wiki.points = wiki.points.filter(point => existing.has(point.path))
    for (const item of wiki.facilities) if (!existing.has(item.path)) item.path = ''
  }
  async function reset() {
    if (!(await confirmAction('还原 Wiki', '将放弃所有未发布的修改并重新载入已发布的 Wiki。', '还原'))) return
    busy.value = true
    try {
      publication.value = await $fetch<WikiPublication>('/api/wiki')
      draft.value = JSON.parse(baseline.value)
      error.value = ''
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    } finally {
      busy.value = false
    }
  }
  async function publish() {
    if (busy.value || !dirty.value) return
    busy.value = true
    error.value = ''
    try {
      const wiki = parseWiki(draft.value)
      publication.value = await $fetch<WikiPublication>('/api/admin/wiki', {
        method: 'PUT',
        body: { wiki, revision: publication.value.revision }
      })
      draft.value = JSON.parse(baseline.value)
      clearNuxtData('public-wiki')
      MessagePlugin.success('Wiki 已发布')
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    } finally {
      busy.value = false
    }
  }
  onBeforeRouteLeave(
    () =>
      !busy.value &&
      (!dirty.value ||
        confirmAction('离开 Wiki 编辑器', storageError.value || '当前修改尚未发布，下次可在本机继续编辑。', '离开'))
  )
  return { draft, publication, pages, dirty, busy, error, storageError, publish, reset, clearMissingLinks }
}
