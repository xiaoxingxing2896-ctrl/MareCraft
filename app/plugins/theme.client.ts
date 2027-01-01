import { normalizeThemePreference } from '#shared/theme'

export default defineNuxtPlugin(nuxtApp => {
  const { preference, systemDark, resolvedTheme } = useSiteTheme()
  const cookie = useThemePreferenceCookie()
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  preference.value = normalizeThemePreference(cookie.value)
  systemDark.value = query.matches
  const syncSystem = (event: MediaQueryListEvent) => {
    systemDark.value = event.matches
  }
  query.addEventListener('change', syncSystem)
  const stopTheme = watch(
    resolvedTheme,
    theme => {
      document.documentElement.setAttribute('theme-mode', theme)
      document.documentElement.style.colorScheme = theme
    },
    { immediate: true, flush: 'sync' }
  )
  const stopPreference = watch(
    preference,
    value => {
      cookie.value = value
    },
    { flush: 'sync' }
  )
  const stopCookie = watch(
    cookie,
    value => {
      preference.value = normalizeThemePreference(value)
    },
    { flush: 'sync' }
  )
  const cleanup = () => {
    query.removeEventListener('change', syncSystem)
    stopTheme()
    stopPreference()
    stopCookie()
  }
  nuxtApp.vueApp.onUnmount(cleanup)
  if (import.meta.hot) import.meta.hot.dispose(cleanup)
})
