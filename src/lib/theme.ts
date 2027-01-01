export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_COOKIE = 'mc_theme';

export function normalizeTheme(value: string | undefined): ThemePreference {
  if (value === 'light' || value === 'dark') return value;
  return 'system';
}

export function themeCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  };
}

export function themeLabel(value: ThemePreference): string {
  if (value === 'light') return '浅色';
  if (value === 'dark') return '深色';
  return '跟随系统';
}

