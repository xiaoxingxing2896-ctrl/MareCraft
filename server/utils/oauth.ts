import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createError, deleteCookie, getCookie, getRequestURL, setCookie, type H3Event } from 'h3'
import { isValidEmail } from '#shared/auth'
import { oauthProviderIds, type OAuthAdminSettings, type OAuthProviderId, type OAuthSettingsInput } from '#shared/oauth'
import { getDb, transaction } from './db'
import { fail } from './http'

export type OAuthProvider = OAuthProviderId

export interface OAuthProfile {
  providerUserId: string
  email: string
  emailVerified: boolean
  name: string
  avatar: string
}

interface ProviderConfig {
  clientId: string
  clientSecret: string
}

interface StoredConfig {
  baseUrl: string
  providers: Partial<Record<OAuthProviderId, { enabled?: boolean; clientId?: string; clientSecret?: string }>>
}

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000
const OAUTH_STATE_COOKIE = 'marecraft_oauth'

function oauthRow() {
  return getDb().prepare('SELECT body,revision FROM oauth_settings WHERE id=1').get() as
    { body: string; revision: number } | undefined
}
function storedConfig(): StoredConfig {
  const row = oauthRow()
  if (!row) return { baseUrl: '', providers: {} }
  try {
    const body = JSON.parse(row.body)
    return { baseUrl: typeof body?.baseUrl === 'string' ? body.baseUrl : '', providers: body?.providers || {} }
  } catch {
    return { baseUrl: '', providers: {} }
  }
}
function resolvedProvider(provider: OAuthProviderId, config: StoredConfig) {
  const { enabled = false, clientId = '', clientSecret = '' } = config.providers[provider] || {}
  return { enabled, clientId, clientSecret }
}

export function oauthProviders(): Record<OAuthProvider, boolean> {
  const config = storedConfig()
  const result = {} as Record<OAuthProvider, boolean>
  for (const provider of oauthProviderIds) {
    const item = resolvedProvider(provider, config)
    result[provider] = item.enabled && !!item.clientId && !!item.clientSecret
  }
  return result
}

export function getOAuthAdminSettings(): OAuthAdminSettings {
  const row = oauthRow()
  const config = storedConfig()
  return {
    revision: row?.revision || 0,
    baseUrl: config.baseUrl,
    providers: oauthProviderIds.map(provider => {
      const item = resolvedProvider(provider, config)
      return {
        id: provider,
        enabled: item.enabled,
        clientId: item.clientId,
        clientSecretSet: !!item.clientSecret,
        ready: item.enabled && !!item.clientId && !!item.clientSecret
      }
    })
  }
}

const str = (value: unknown, max: number) =>
  typeof value === 'string' && value.length <= max ? value.trim() : fail('请检查第三方登录配置的格式及长度')

export function saveOAuthSettings(value: unknown): OAuthAdminSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('请填写第三方登录配置')
  const input = value as OAuthSettingsInput
  if (typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0)
    fail('第三方登录设置版本不正确')
  const baseInput = typeof input.baseUrl === 'string' ? input.baseUrl.trim().replace(/\/+$/, '') : ''
  if (baseInput && (!/^https?:\/\/[^\s/?#]+(\/[^\s#?]*)?$/.test(baseInput) || baseInput.length > 300))
    fail('站点地址需为完整的 http(s) 地址，例如 https://example.com')
  const previous = storedConfig()
  const providers: StoredConfig['providers'] = {}
  for (const provider of oauthProviderIds) {
    const item = (input.providers || {})[provider] || ({} as Record<string, unknown>)
    if (typeof item.enabled !== 'boolean') fail('请检查第三方登录开关')
    const clientId = str(item.clientId ?? '', 300)
    const secret = item.clientSecret === undefined ? '' : str(item.clientSecret, 500)
    const clientSecret = secret || previous.providers[provider]?.clientSecret || ''
    if (item.enabled && (!clientId || !clientSecret)) fail('请填写启用平台的 Client ID 和 Client Secret')
    providers[provider] = { enabled: item.enabled, clientId, clientSecret }
  }
  return transaction(getDb(), () => {
    const current = oauthRow()
    if ((current?.revision || 0) !== input.revision) fail('第三方登录设置已更新，请刷新后重试', 409)
    const body = JSON.stringify({ baseUrl: baseInput, providers })
    getDb()
      .prepare(
        'INSERT INTO oauth_settings(id,body,revision) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=oauth_settings.revision+1'
      )
      .run(body)
    return getOAuthAdminSettings()
  })
}

function providerConfig(provider: OAuthProvider): ProviderConfig {
  const item = resolvedProvider(provider, storedConfig())
  if (!item.enabled || !item.clientId || !item.clientSecret)
    throw createError({ statusCode: 400, message: '该登录方式未配置' })
  return { clientId: item.clientId, clientSecret: item.clientSecret }
}

function publicOrigin(event: H3Event): string {
  const configured = storedConfig().baseUrl.replace(/\/$/, '')
  if (configured) return configured
  return getRequestURL(event).origin
}

export function callbackUri(event: H3Event, provider: OAuthProvider): string {
  return `${publicOrigin(event)}/api/auth/oauth/${provider}/callback`
}

export interface OAuthFlow {
  authorizeUrl: string
}

export function startFlow(event: H3Event, provider: OAuthProvider): OAuthFlow {
  const { clientId } = providerConfig(provider)
  const verifier = randomBytes(48).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(24).toString('base64url')
  const redirectUri = callbackUri(event, provider)

  let authorizeUrl: string
  const uuid = randomUUID()

  if (provider === 'google') {
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account'
    })
    authorizeUrl = `https://accounts.google.com/o/oauth2/v2/auth?${query}`
  } else {
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'vkid_personal email',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      uuid
    })
    authorizeUrl = `https://id.vk.com/authorize?${query}`
  }

  setCookie(
    event,
    OAUTH_STATE_COOKIE,
    JSON.stringify({ provider, state, verifier, uuid, expires: Date.now() + OAUTH_STATE_TTL_MS }),
    {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: OAUTH_STATE_TTL_MS / 1000,
      secure: getRequestProtocol(event) === 'https'
    }
  )

  return { authorizeUrl }
}

export interface OAuthCallbackResult {
  profile: OAuthProfile
}

interface StoredFlow {
  provider: OAuthProvider
  state: string
  verifier: string
  uuid: string
  expires: number
}

function readFlow(event: H3Event, provider: OAuthProvider): StoredFlow {
  const raw = getCookie(event, OAUTH_STATE_COOKIE)
  deleteCookie(event, OAUTH_STATE_COOKIE, { path: '/' })
  if (!raw) throw createError({ statusCode: 400, message: '登录会话已过期，请重试' })
  const flow = JSON.parse(raw) as StoredFlow
  if (flow.provider !== provider || !(flow.expires > Date.now()))
    throw createError({ statusCode: 400, message: '登录方式不匹配，请重试' })
  return flow
}

async function exchangeGoogle(code: string, config: ProviderConfig, redirectUri: string, verifier: string) {
  const response = await $fetch<{ access_token?: string; error?: string }>('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier
    }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' }
  })
  if (!response.access_token) throw createError({ statusCode: 502, message: 'Google 授权交换失败' })
  return $fetch<{ sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string }>(
    'https://openidconnect.googleapis.com/v1/userinfo',
    { headers: { authorization: `Bearer ${response.access_token}` } }
  )
}

async function exchangeVk(
  code: string,
  config: ProviderConfig,
  redirectUri: string,
  flow: StoredFlow,
  deviceId?: string
) {
  const token = await $fetch<{ access_token?: string }>('https://id.vk.com/oauth2/auth', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      device_id: deviceId || flow.uuid,
      redirect_uri: redirectUri,
      code,
      code_verifier: flow.verifier,
      state: flow.state
    }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' }
  })
  if (!token.access_token) throw createError({ statusCode: 502, message: 'VK 授权交换失败' })
  const info = await $fetch<{
    user?: { vk_user_id?: number; email?: string; first_name?: string; last_name?: string; avatar?: string }
  }>('https://id.vk.com/oauth2/user_info', {
    method: 'POST',
    body: new URLSearchParams({ access_token: token.access_token }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' }
  })
  const user = info.user || {}
  return {
    sub: String(user.vk_user_id || ''),
    email: user.email,
    email_verified: Boolean(user.email),
    name: [user.first_name, user.last_name].filter(Boolean).join(' '),
    picture: user.avatar
  }
}

export async function handleCallback(
  event: H3Event,
  provider: OAuthProvider,
  query: { code?: string; state?: string; error?: string; device_id?: string }
): Promise<OAuthCallbackResult> {
  const flow = readFlow(event, provider)
  const failure = query.error || (!query.code || query.state !== flow.state ? '授权未完成或已取消' : '')
  if (failure) throw createError({ statusCode: 400, message: failure })

  const config = providerConfig(provider)
  const redirectUri = callbackUri(event, provider)
  const info =
    provider === 'google'
      ? await exchangeGoogle(query.code!, config, redirectUri, flow.verifier)
      : await exchangeVk(query.code!, config, redirectUri, flow, query.device_id)

  if (!info.sub) throw createError({ statusCode: 502, message: '未获取到用户身份' })
  const email = (info.email || '').trim().toLowerCase()
  if (email && !isValidEmail(email)) throw createError({ statusCode: 502, message: '授权返回的邮箱无效' })

  return {
    profile: {
      providerUserId: info.sub,
      email,
      emailVerified: provider === 'vk' ? Boolean(email) : Boolean(info.email_verified && email),
      name: (info.name || '').trim(),
      avatar: info.picture || ''
    }
  }
}
