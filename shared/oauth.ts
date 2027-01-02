export const oauthProviderIds = ['google', 'vk'] as const
export type OAuthProviderId = (typeof oauthProviderIds)[number]

export const oauthProviderLabels: Record<OAuthProviderId, string> = {
  google: 'Google',
  vk: 'VK'
}

export interface OAuthProviderAdmin {
  id: OAuthProviderId
  enabled: boolean
  clientId: string
  clientSecretSet: boolean
  ready: boolean
}

export interface OAuthAdminSettings {
  revision: number
  baseUrl: string
  providers: OAuthProviderAdmin[]
}

export interface OAuthProviderInput {
  enabled: boolean
  clientId: string
  clientSecret?: string
}

export interface OAuthSettingsInput {
  revision: number
  baseUrl: string
  providers: Record<OAuthProviderId, OAuthProviderInput>
}

export function emptyOAuthProvider(id: OAuthProviderId): OAuthProviderInput {
  return { enabled: false, clientId: '', clientSecret: '' }
}
