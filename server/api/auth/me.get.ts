import type { AuthState } from '#shared/auth'

export default defineEventHandler((event): AuthState => ({
  initialized: hasAdmin(),
  user: currentUser(event),
  emailVerification: getSmtpAdminSettings().configured,
  providers: oauthProviders()
}))
