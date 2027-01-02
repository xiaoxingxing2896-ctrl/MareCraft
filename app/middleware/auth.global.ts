export default defineNuxtRouteMiddleware(async to => {
  const app = useNuxtApp()
  const { refresh, state } = useAuth()
  if (import.meta.server) useResponseHeader('Cache-Control').value = 'private, no-store'
  if (!app.isHydrating || !app.payload.serverRendered || !state.value) {
    try {
      await refresh()
    } catch {
      throw createError({ statusCode: 503, message: '暂时无法读取站点配置，请稍后重试' })
    }
  }
  const path = to.path.replace(/\/+$/, '')
  if (!state.value?.initialized) {
    if (path !== '/setup') return navigateTo('/setup', { replace: true })
    return
  }
  if (path === '/setup') return navigateTo('/', { replace: true })
  if ((path === '/admin' || path.startsWith('/admin/')) && state.value.user?.role !== 'admin')
    return navigateTo('/account?admin=1', { replace: true })
})
