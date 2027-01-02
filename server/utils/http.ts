import type { H3Event } from 'h3'

export function fail(message: string, statusCode = 400): never {
  throw createError({ statusCode, message })
}

const limits = new Map<string, { count: number; until: number }>()
export function rateLimit(event: H3Event, action: string, maximum: number) {
  const now = Date.now()
  if (limits.size >= 5000) {
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key)
    if (limits.size >= 5000) fail('服务繁忙，请稍后重试', 503)
  }
  const ip = getRequestIP(event)
  const key = `${action}:${ip}`
  const entry = limits.get(key)
  if (!entry || entry.until <= now) limits.set(key, { count: 1, until: now + 600_000 })
  else if (++entry.count > maximum) fail('操作较频繁，请稍后重试', 429)
}

export async function apiBody(event: H3Event) {
  const body: unknown = await readBody(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('请求格式不正确')
  return body as Record<string, unknown>
}
