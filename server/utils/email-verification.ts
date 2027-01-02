import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { createError } from 'h3'
import { isValidEmail, emailCodePattern, EMAIL_CODE_COOLDOWN_SECONDS, EMAIL_CODE_TTL_SECONDS } from '#shared/auth'
import { getDb } from './db'
import { assertEmailAvailable, createUser, findUserById, updateUserProfile, validateUserInput } from './auth'
import { getSmtpRuntimeConfig, sendVerificationMail } from './smtp'

type Purpose = 'register' | 'profile'
type CodeRow = { nonce: string; code_hash: string; sent_at: number; expires_at: number; attempts: number }
const codeHash = (nonce: string, code: string) => createHash('sha256').update(`${nonce}:${code}`).digest('hex')
const normalize = (email: string) => email.trim().toLowerCase()
export async function requestEmailCode(emailInput: string, purpose: Purpose, userId: number, locale: string) {
  const email = normalize(emailInput)
  if (!isValidEmail(email)) throw createError({ statusCode: 400, message: '请填写有效的邮箱地址' })
  assertEmailAvailable(email, userId)
  getSmtpRuntimeConfig()
  const db = getDb()
  const now = Date.now()
  const nonce = randomUUID()
  const code = String(randomInt(0, 1000000)).padStart(6, '0')
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db
      .prepare('SELECT sent_at FROM email_verifications WHERE email=? AND purpose=? AND user_id=?')
      .get(email, purpose, userId) as { sent_at: number } | undefined
    if (current && now - current.sent_at < EMAIL_CODE_COOLDOWN_SECONDS * 1000) {
      const retryAfter = Math.ceil((EMAIL_CODE_COOLDOWN_SECONDS * 1000 - now + current.sent_at) / 1000)
      throw createError({ statusCode: 429, message: `请在 ${retryAfter} 秒后重新发送`, data: { retryAfter } })
    }
    db.prepare('DELETE FROM email_verifications WHERE expires_at < ?').run(now - 86400000)
    db.prepare(
      'INSERT INTO email_verifications(email,purpose,user_id,nonce,code_hash,sent_at,expires_at,attempts) VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(email,purpose,user_id) DO UPDATE SET nonce=excluded.nonce,code_hash=excluded.code_hash,sent_at=excluded.sent_at,expires_at=excluded.expires_at,attempts=0'
    ).run(email, purpose, userId, nonce, codeHash(nonce, code), now, now + EMAIL_CODE_TTL_SECONDS * 1000)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  try {
    await sendVerificationMail(email, code, locale)
  } catch (error) {
    db.prepare('DELETE FROM email_verifications WHERE email=? AND purpose=? AND user_id=? AND nonce=?').run(
      email,
      purpose,
      userId,
      nonce
    )
    throw error
  }
  return { ok: true, retryAfter: EMAIL_CODE_COOLDOWN_SECONDS, expiresIn: EMAIL_CODE_TTL_SECONDS }
}
function verifyEmailCode(emailInput: string, purpose: Purpose, userId: number, code: string) {
  const email = normalize(emailInput)
  if (!isValidEmail(email) || !emailCodePattern.test(code))
    throw createError({ statusCode: 400, message: '请输入邮箱收到的 6 位验证码' })
  const db = getDb()
  const row = db
    .prepare('SELECT * FROM email_verifications WHERE email=? AND purpose=? AND user_id=?')
    .get(email, purpose, userId) as CodeRow | undefined
  if (!row || row.expires_at <= Date.now()) throw createError({ statusCode: 400, message: '验证码已失效，请重新发送' })
  if (row.attempts >= 5) throw createError({ statusCode: 429, message: '验证码尝试次数过多，请重新发送' })
  if (!timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(codeHash(row.nonce, code), 'hex'))) {
    db.prepare(
      'UPDATE email_verifications SET attempts=attempts+1 WHERE email=? AND purpose=? AND user_id=? AND nonce=?'
    ).run(email, purpose, userId, row.nonce)
    throw createError({ statusCode: 400, message: '验证码错误，请检查邮箱中的验证码' })
  }
  return { email, nonce: row.nonce }
}
function consumeCode(proof: { email: string; nonce: string }, purpose: Purpose, userId: number) {
  const result = getDb()
    .prepare(
      'DELETE FROM email_verifications WHERE email=? AND purpose=? AND user_id=? AND nonce=? AND expires_at>? AND attempts<5'
    )
    .run(proof.email, purpose, userId, proof.nonce, Date.now())
  if (result.changes !== 1) throw createError({ statusCode: 400, message: '验证码已失效，请重新发送' })
}
function verifiedWrite<T>(
  proof: { email: string; nonce: string },
  purpose: Purpose,
  userId: number,
  action: () => T
): T {
  const db = getDb()
  db.exec('BEGIN IMMEDIATE')
  try {
    consumeCode(proof, purpose, userId)
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function createVerifiedUser(input: { username: string; email: string; password: string }, code: string) {
  validateUserInput(input)
  const proof = verifyEmailCode(input.email, 'register', 0, code)
  return verifiedWrite(proof, 'register', 0, () => createUser({ ...input, role: 'user', emailVerified: true }))
}
export function saveVerifiedProfile(userId: number, input: { username: string; email: string }, code: string) {
  const current = findUserById(userId)!
  const needsCode = input.email.trim().toLowerCase() !== current.email.toLowerCase() || !!code
  if (!needsCode) return updateUserProfile(userId, input)
  const proof = verifyEmailCode(input.email, 'profile', userId, code)
  return verifiedWrite(proof, 'profile', userId, () => updateUserProfile(userId, input, true))
}
