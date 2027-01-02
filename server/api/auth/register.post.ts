import { isValidEmail } from '#shared/auth'

export default defineEventHandler(async event => {
  if (!hasAdmin()) fail('站点尚未完成初始化', 409)
  rateLimit(event, 'register', 10)
  const { username, email, password, verificationCode } = await apiBody(event)
  if (typeof username !== 'string' || typeof password !== 'string') fail('请填写用户名和密码')
  if (typeof email !== 'string' || !isValidEmail(email.trim())) fail('请填写有效的邮箱')
  const input = { username, email, password }
  const user = getSmtpAdminSettings().configured
    ? createVerifiedUser(input, typeof verificationCode === 'string' ? verificationCode : '')
    : transaction(getDb(), () => createUser(input))
  createSession(event, user.id)
  return { user }
})
