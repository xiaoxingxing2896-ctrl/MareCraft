export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'
export const themeCookieName = 'marecraft_theme'

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}
export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  return preference === 'system' ? (systemDark ? 'dark' : 'light') : preference
}

function initializeTheme(cookieName: string) {
  // The inline script is serialized by the SSR build before it runs in the browser.
  const { document } = globalThis
  let preference = 'system'
  try {
    const cookie = document.cookie.split(';').find(item => item.trim().startsWith(cookieName + '='))
    const value = cookie ? decodeURIComponent(cookie.trim().slice(cookieName.length + 1)) : ''
    if (value === 'light' || value === 'dark') preference = value
  } catch {}
  const dark =
    preference === 'dark' || (preference === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches)
  const theme = dark ? 'dark' : 'light'
  document.documentElement.setAttribute('theme-mode', theme)
  document.documentElement.style.colorScheme = theme
}
export const themeInitScript = `(${initializeTheme.toString()})(${JSON.stringify(themeCookieName)})`
