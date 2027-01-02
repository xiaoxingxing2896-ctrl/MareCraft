import type { AuthState, AuthUser } from '#shared/auth'

export function useAuth() {
  const state = useState<AuthState | null>('auth', () => null)
  const user = computed(() => state.value?.user ?? null)
  const isAdmin = computed(() => user.value?.role === 'admin')
  const request = useRequestFetch()
  async function refresh() {
    state.value = await request<AuthState>('/api/auth/me', { retry: false })
    return state.value
  }
  function setUser(value: AuthUser | null) {
    if (state.value) state.value.user = value
  }
  async function signOut() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
    clearNuxtData(key => key.startsWith('admin-'))
    await navigateTo('/account')
  }
  return { state, user, isAdmin, refresh, setUser, signOut }
}
