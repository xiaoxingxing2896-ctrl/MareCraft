import { normalizeThemePreference, resolveTheme, themeCookieName, type ThemePreference } from '#shared/theme'

export function useThemePreferenceCookie() {
  return useCookie<ThemePreference>(themeCookieName, {
    default: () => 'system',
    decode: normalizeThemePreference,
    encode: value => value,
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365
  })
}

export function useSiteTheme() {
  const preference = useState<ThemePreference>('site-theme-preference', () =>
    normalizeThemePreference(useThemePreferenceCookie().value)
  )
  const systemDark = useState<boolean>('site-theme-system-dark', () => false)
  const resolvedTheme = computed(() => resolveTheme(preference.value, systemDark.value))
  const setPreference = (value: ThemePreference) => {
    preference.value = normalizeThemePreference(value)
  }
  return { preference, systemDark, resolvedTheme, setPreference }
}
