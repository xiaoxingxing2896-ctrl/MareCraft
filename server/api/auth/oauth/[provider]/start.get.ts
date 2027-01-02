import { oauthProviderIds, type OAuthProviderId } from '#shared/oauth'

export default defineEventHandler(event => {
  const provider = getRouterParam(event, 'provider') as OAuthProviderId
  if (!hasAdmin() || !oauthProviderIds.includes(provider) || !oauthProviders()[provider])
    fail('该登录方式尚未启用', 404)
  return sendRedirect(event, startFlow(event, provider).authorizeUrl)
})
