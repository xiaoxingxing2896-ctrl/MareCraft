import { isValidPassword, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } from '#shared/auth'

export default defineEventHandler(async event => {
  const user = requireUser(event)
  rateLimit(event, 'auth-password', 10)
  const body = await apiBody(event)
  if (
    typeof body?.currentPassword !== 'string' ||
    (user.hasPassword && !body.currentPassword) ||
    body.currentPassword.length > MAX_PASSWORD_LENGTH
  )
    throw createError({ statusCode: 400, message: '请输入有效的当前密码' })
  if (typeof body?.newPassword !== 'string' || !isValidPassword(body.newPassword))
    throw createError({ statusCode: 400, message: `新密码需为 ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} 位` })
  if (body.newPassword !== body.confirmPassword)
    throw createError({ statusCode: 400, message: '两次输入的新密码不一致' })
  if (!updatePassword(user.id, body.currentPassword, body.newPassword))
    throw createError({ statusCode: 401, message: '当前密码错误' })
  revokeOtherSessions(event, user.id)
  return { ok: true }
})
