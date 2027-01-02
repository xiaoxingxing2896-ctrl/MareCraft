export default defineEventHandler(async event => {
  if (!hasAdmin()) throw createError({ statusCode: 409, message: '站点尚未完成初始化' })
  const body = await apiBody(event)
  const purpose = body?.purpose
  if (purpose !== 'register' && purpose !== 'profile')
    throw createError({ statusCode: 400, message: '验证码用途不正确' })
  const userId = purpose === 'profile' ? requireUser(event).id : 0
  if (typeof body.email !== 'string') throw createError({ statusCode: 400, message: '请填写邮箱地址' })
  rateLimit(event, 'auth-email-code', 10)
  return requestEmailCode(body.email, purpose, userId, body.locale === 'en' ? 'en' : 'zh')
})
