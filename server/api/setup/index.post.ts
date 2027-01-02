import { isValidEmail } from '#shared/auth'

export default defineEventHandler(async event => {
  if (hasAdmin()) fail('站点已完成初始化', 409)
  rateLimit(event, 'setup', 10)
  const input = await apiBody(event)
  const username = typeof input.username === 'string' ? input.username.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const email = typeof input.email === 'string' ? input.email.trim() : ''
  if (!isValidEmail(email)) fail('请填写有效的管理员邮箱')
  const user = transaction(getDb(), () => {
    if (hasAdmin()) fail('站点已完成初始化', 409)
    return createUser({ username, password, email, role: 'admin' })
  })
  createSession(event, user.id)
  return { initialized: true, user }
})
