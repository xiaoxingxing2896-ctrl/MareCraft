export default defineEventHandler(async event => {
  const { username, email, verificationCode } = await apiBody(event)
  const user = requireUser(event)
  if (typeof username !== 'string' || typeof email !== 'string') fail('请填写用户名和邮箱')
  const input = { username, email }
  const updated = getSmtpAdminSettings().configured
    ? saveVerifiedProfile(user.id, input, typeof verificationCode === 'string' ? verificationCode : '')
    : transaction(getDb(), () => updateUserProfile(user.id, input))
  if (user.email.toLowerCase() !== updated.email.toLowerCase()) revokeOtherSessions(event, user.id)
  return { user: updated }
})
