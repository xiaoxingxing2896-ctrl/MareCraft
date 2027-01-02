import { oauthProviderIds, type OAuthProviderId } from '#shared/oauth'

export default defineEventHandler(async event => {
  const provider = getRouterParam(event, 'provider') as OAuthProviderId
  if (!hasAdmin() || !oauthProviderIds.includes(provider)) fail('不支持的登录方式', 404)
  const error = (reason: string) => sendRedirect(event, '/account?oauth_error=' + reason)
  try {
    const query = getQuery(event)
    const read = (key: string) => (typeof query[key] === 'string' ? query[key] : undefined)
    const { profile } = await handleCallback(event, provider, {
      code: read('code'),
      state: read('state'),
      device_id: read('device_id'),
      error: read('error')
    })
    const db = getDb()
    const userId = transaction(db, () => {
      const linked = findOauthUserId(provider, profile.providerUserId)
      if (linked) return linked
      if (!profile.emailVerified || findUserIdByEmail(profile.email)) return null
      const user = createOauthUser(profile)
      linkOauthAccount(provider, profile.providerUserId, user.id)
      return user.id
    })
    if (!userId) return error('email')
    if (!db.prepare('SELECT 1 FROM users WHERE id=? AND disabled=0').get(userId)) return error('disabled')
    markUserLogin(userId)
    createSession(event, userId)
    return sendRedirect(event, '/account')
  } catch {
    return error('cancelled')
  }
})
