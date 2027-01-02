import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { createError, deleteCookie, getCookie, setCookie, type H3Event } from 'h3'
import {
  isValidEmail,
  isValidPassword,
  isValidUsername,
  MIN_PASSWORD_LENGTH,
  type AuthUser,
  type UserRole
} from '#shared/auth'
import { getDb } from './db'

const COOKIE_NAME = 'marecraft_session'
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

interface UserRow {
  id: number
  username: string
  email: string
  avatar: string
  email_verified_at: string | null
  password_hash: string
  role: UserRole
  created_at: string
  last_login_at: string | null
  disabled: number
}

const toUser = (row: UserRow): AuthUser => ({
  id: row.id,
  username: row.username,
  email: row.email,
  emailVerified: !!row.email_verified_at,
  avatar: row.avatar || '',
  role: row.role,
  createdAt: row.created_at,
  hasPassword: row.password_hash.startsWith('scrypt:'),
  lastLoginAt: row.last_login_at
})

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 32).toString('hex')
  return `scrypt:${salt}:${hash}`
}

function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(':')
  if (scheme !== 'scrypt' || !salt || !hash) return false

  const expected = Buffer.from(hash, 'hex')
  const actual = scryptSync(password, salt, expected.length)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function hasAdmin(): boolean {
  const row = getDb().prepare("SELECT 1 AS ok FROM users WHERE role = 'admin' AND disabled = 0 LIMIT 1").get()
  return Boolean(row)
}

export function findUserById(id: number): AuthUser | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined
  return row ? toUser(row) : null
}

function findUserByIdentifier(identifier: string): UserRow | undefined {
  return getDb()
    .prepare(
      "SELECT * FROM users WHERE username = ? COLLATE NOCASE OR (email <> '' AND email = ? COLLATE NOCASE) LIMIT 1"
    )
    .get(identifier, identifier) as UserRow | undefined
}

export interface CreateUserInput {
  username: string
  email: string
  password: string
  role?: UserRole
  emailVerified?: boolean
}

export function validateUserInput(input: CreateUserInput) {
  const username = input.username.trim()
  const email = input.email.trim()
  if (!isValidUsername(username))
    throw createError({ statusCode: 400, message: '用户名需为 3-20 位字母、数字、下划线或连字符' })
  if (email && !isValidEmail(email)) throw createError({ statusCode: 400, message: '请填写有效的邮箱' })
  if (!isValidPassword(input.password))
    throw createError({ statusCode: 400, message: `密码长度需为 ${MIN_PASSWORD_LENGTH}-128 位` })
  if (findUserByIdentifier(username)) throw createError({ statusCode: 409, message: '用户名已被使用' })
  if (email && findUserByIdentifier(email)) throw createError({ statusCode: 409, message: '邮箱已被使用' })
  return { username, email }
}

export function createUser(input: CreateUserInput): AuthUser {
  const { username, email } = validateUserInput(input)
  const now = new Date().toISOString()
  const info = getDb()
    .prepare(
      'INSERT INTO users (username, email, password_hash, role, created_at, email_verified_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(username, email, hashPassword(input.password), input.role || 'user', now, input.emailVerified ? now : null)

  return findUserById(Number(info.lastInsertRowid))!
}

export function checkCredentials(identifier: string, password: string): AuthUser | null {
  const target = findUserByIdentifier(identifier.trim())
  if (!target || target.disabled || !verifyPassword(password, target.password_hash)) return null
  getDb().prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), target.id)
  return findUserById(target.id)
}

function sessionHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function sessionId(event: H3Event) {
  const cookie = getCookie(event, COOKIE_NAME)
  return cookie ? sessionHash(cookie) : ''
}

export function createSession(event: H3Event, userId: number) {
  const token = randomBytes(32).toString('hex')
  const now = Date.now()

  const db = getDb()
  db.prepare('DELETE FROM sessions WHERE token = ? OR expires_at <= ?').run(sessionId(event), now)
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    sessionHash(token),
    userId,
    now + SESSION_TTL_MS
  )

  setCookie(event, COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
    secure: getRequestProtocol(event) === 'https'
  })
}

export function currentUser(event: H3Event): AuthUser | null {
  const token = sessionId(event)
  if (!token) return null

  const row = getDb()
    .prepare('SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?')
    .get(token) as (UserRow & { expires_at: number }) | undefined

  if (!row || row.disabled) return null
  if (row.expires_at <= Date.now()) {
    getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token)
    return null
  }
  return toUser(row)
}

export function requireAdmin(event: H3Event): AuthUser {
  const user = currentUser(event)
  if (!user) throw createError({ statusCode: 401, message: '需要管理员登录' })
  if (user.role !== 'admin') throw createError({ statusCode: 403, message: '需要管理员权限' })
  return user
}

export function requireUser(event: H3Event): AuthUser {
  const user = currentUser(event)
  if (!user) throw createError({ statusCode: 401, message: '请先登录账户' })
  return user
}

export function updateUserProfile(
  userId: number,
  input: { username: string; email: string },
  verifiedEmail = false
): AuthUser {
  const username = input.username.trim()
  const email = input.email.trim()
  if (!isValidUsername(username))
    throw createError({ statusCode: 400, message: '用户名需为 3-20 位字母、数字、下划线或连字符' })
  if (email && !isValidEmail(email)) throw createError({ statusCode: 400, message: '请填写有效的邮箱' })
  const db = getDb()
  const taken = (value: string) =>
    db
      .prepare(
        "SELECT id FROM users WHERE id <> ? AND (username = ? COLLATE NOCASE OR (email <> '' AND email = ? COLLATE NOCASE)) LIMIT 1"
      )
      .get(userId, value, value)
  if (taken(username)) throw createError({ statusCode: 409, message: '用户名已被使用' })
  if (email && taken(email)) throw createError({ statusCode: 409, message: '邮箱已被使用' })
  const current = findUserById(userId)!
  const changedEmail = email.toLowerCase() !== current.email.toLowerCase()
  if (changedEmail && !isValidEmail(email)) throw createError({ statusCode: 400, message: '请填写有效的邮箱' })
  db.prepare(
    'UPDATE users SET username = ?, email = ?, email_verified_at = CASE WHEN ? THEN ? ELSE email_verified_at END, revision = revision + 1 WHERE id = ?'
  ).run(username, email, Number(changedEmail || verifiedEmail), verifiedEmail ? new Date().toISOString() : null, userId)
  return findUserById(userId)!
}

export function assertEmailAvailable(email: string, excludeUserId = 0) {
  if (
    getDb()
      .prepare(
        'SELECT id FROM users WHERE id <> ? AND (username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE) LIMIT 1'
      )
      .get(excludeUserId, email, email)
  )
    throw createError({ statusCode: 409, message: '邮箱已被使用' })
}

export function setUserAvatar(userId: number, avatar: string): AuthUser {
  getDb().prepare('UPDATE users SET avatar = ?, revision = revision + 1 WHERE id = ?').run(avatar, userId)
  return findUserById(userId)!
}

export function revokeOtherSessions(event: H3Event, userId: number) {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(userId, sessionId(event))
}

export function updatePassword(userId: number, currentPassword: string, newPassword: string): boolean {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined
  if (!row || (!row.password_hash.startsWith('oauth:') && !verifyPassword(currentPassword, row.password_hash)))
    return false
  if (!isValidPassword(newPassword)) return false

  getDb()
    .prepare('UPDATE users SET password_hash = ?, revision = revision + 1 WHERE id = ?')
    .run(hashPassword(newPassword), userId)
  return true
}

export function setUserPassword(userId: number, password: string) {
  if (!isValidPassword(password))
    throw createError({ statusCode: 400, message: `密码长度需为 ${MIN_PASSWORD_LENGTH}-128 位` })
  getDb()
    .prepare('UPDATE users SET password_hash = ?, revision = revision + 1 WHERE id = ?')
    .run(hashPassword(password), userId)
}

export function endSession(event: H3Event) {
  const token = sessionId(event)
  if (token) getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token)
  deleteCookie(event, COOKIE_NAME, { path: '/' })
}

export function findOauthUserId(provider: string, providerUserId: string): number | null {
  const row = getDb()
    .prepare('SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ? LIMIT 1')
    .get(provider, providerUserId) as { user_id: number } | undefined
  return row?.user_id ?? null
}

export function findUserIdByEmail(email: string): number | null {
  if (!email) return null
  const row = getDb()
    .prepare("SELECT id FROM users WHERE email <> '' AND email = ? COLLATE NOCASE LIMIT 1")
    .get(email) as { id: number } | undefined
  return row?.id ?? null
}

function oauthUsername(base: string): string {
  const cleaned =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 14) || 'user'
  let name = cleaned.length >= 3 ? cleaned : `${cleaned}${randomBytes(2).toString('hex')}`
  while (findUserByIdentifier(name)) name = `${cleaned.slice(0, 10)}${randomBytes(3).toString('hex')}`.slice(0, 20)
  return name
}

export function createOauthUser(profile: { email: string; name: string }): AuthUser {
  const now = new Date().toISOString()
  const base = (profile.email ? profile.email.split('@')[0] : profile.name) || 'user'
  const info = getDb()
    .prepare(
      "INSERT INTO users (username, email, password_hash, role, created_at, email_verified_at) VALUES (?, ?, ?, 'user', ?, ?)"
    )
    .run(oauthUsername(base), profile.email, `oauth:${randomBytes(32).toString('hex')}`, now, now)
  return findUserById(Number(info.lastInsertRowid))!
}

export function linkOauthAccount(provider: string, providerUserId: string, userId: number) {
  getDb()
    .prepare('INSERT INTO oauth_accounts (provider, provider_user_id, user_id, created_at) VALUES (?, ?, ?, ?)')
    .run(provider, providerUserId, userId, new Date().toISOString())
}

export function markUserLogin(userId: number) {
  getDb().prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), userId)
}
