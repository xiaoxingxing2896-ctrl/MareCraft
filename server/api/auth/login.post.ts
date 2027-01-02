import { MAX_PASSWORD_LENGTH } from '#shared/auth'

export default defineEventHandler(async event => {
  rateLimit(event, 'login', 30)
  const { identifier, password } = await apiBody(event)
  if (
    typeof identifier !== 'string' ||
    !identifier.trim() ||
    identifier.length > 254 ||
    typeof password !== 'string' ||
    !password ||
    password.length > MAX_PASSWORD_LENGTH
  )
    fail('请填写用户名或邮箱和密码')
  const user = checkCredentials(identifier, password)
  if (!user) fail('账户不可用或用户名、密码错误', 401)
  createSession(event, user.id)
  return { user }
})
