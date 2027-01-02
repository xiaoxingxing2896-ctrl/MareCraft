import { MAX_AVATAR_BYTES } from '#shared/auth'
import { tileMaxBytes } from '#shared/world'
import { IMAGE_MAX_BYTES } from '#shared/images'

export default defineEventHandler(event => {
  const path = event.path.split('?')[0]!
  if (!path.startsWith('/api/')) return
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (['GET', 'HEAD'].includes(event.method)) return
  const origin = getHeader(event, 'origin')
  if (
    getHeader(event, 'sec-fetch-site') === 'cross-site' ||
    (origin && URL.parse(origin)?.host !== getHeader(event, 'host'))
  )
    fail('请从本站提交操作', 403)

  if (path === '/api/admin/map/tiles') rateLimit(event, 'tile-upload', 1200)
  else rateLimit(event, 'write', 160)
  if (event.method === 'DELETE' || path === '/api/auth/logout') return
  const uploadLimit =
    path === '/api/auth/avatar'
      ? MAX_AVATAR_BYTES
      : path === '/api/history/images' || path === '/api/admin/wiki/images'
        ? IMAGE_MAX_BYTES
        : path === '/api/admin/map/tiles'
          ? tileMaxBytes
          : 0
  const type = getHeader(event, 'content-type')?.split(';')[0]
  if (type !== (uploadLimit ? 'multipart/form-data' : 'application/json')) fail('请求类型不正确', 415)
  const length = Number(getHeader(event, 'content-length'))
  if (!Number.isSafeInteger(length) || length < 0) fail('请提供请求长度', 411)
  const max = uploadLimit
    ? uploadLimit + 65536
    : path === '/api/admin/transit' || path === '/api/admin/wiki'
      ? 1024 * 1024
      : path.startsWith('/api/history')
        ? 65536
        : 16384
  if (length > max) fail('提交内容过大', 413)
})
