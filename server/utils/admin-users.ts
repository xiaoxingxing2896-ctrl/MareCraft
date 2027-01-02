import { createError, type H3Event } from 'h3'
import { isValidEmail, isValidPassword, isValidUsername, type AuthUser } from '#shared/auth'
import type { AdminUser, AdminUserDraft, AdminUserList } from '#shared/admin-users'
import { createUser, sessionId, setUserPassword } from './auth'
import { getDb, transaction } from './db'

type UserRow = {
  id: number
  username: string
  email: string
  email_verified_at: string | null
  avatar: string
  role: 'admin' | 'user'
  disabled: number
  revision: number
  created_at: string
  last_login_at: string | null
}
const columns = 'id, username, email, email_verified_at, avatar, role, disabled, revision, created_at, last_login_at'
const userFromRow = (row: UserRow): AdminUser => ({
  id: row.id,
  username: row.username,
  email: row.email,
  emailVerified: !!row.email_verified_at,
  avatar: row.avatar,
  role: row.role,
  disabled: !!row.disabled,
  revision: row.revision,
  createdAt: row.created_at,
  lastLoginAt: row.last_login_at
})

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw createError({ statusCode: 400, message: '账户资料格式不正确' })
  return value as Record<string, unknown>
}

function draft(value: unknown): AdminUserDraft {
  const input = object(value)
  const username = typeof input.username === 'string' ? input.username.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim() : ''
  if (!isValidUsername(username))
    throw createError({ statusCode: 400, message: '用户名需为 3-20 位字母、数字、下划线或连字符' })
  if (typeof input.email !== 'string' || (email && !isValidEmail(email)))
    throw createError({ statusCode: 400, message: '请填写有效的邮箱' })
  if (input.role !== 'admin' && input.role !== 'user')
    throw createError({ statusCode: 400, message: '请选择有效的用户角色' })
  if (typeof input.disabled !== 'boolean' || typeof input.emailVerified !== 'boolean')
    throw createError({ statusCode: 400, message: '请选择有效的账户状态' })
  return { username, email, role: input.role, disabled: input.disabled, emailVerified: !!email && input.emailVerified }
}

function userById(id: number): AdminUser {
  const row = getDb().prepare(`SELECT ${columns} FROM users WHERE id = ?`).get(id) as UserRow | undefined
  if (!row) throw createError({ statusCode: 404, message: '用户不存在' })
  return userFromRow(row)
}

export function adminUserId(value: string | undefined): number {
  const id = Number(value)
  if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(id) || id <= 0)
    throw createError({ statusCode: 400, message: '用户编号不正确' })
  return id
}

function revision(input: Record<string, unknown>, current: AdminUser) {
  if (!Number.isSafeInteger(input.revision) || input.revision !== current.revision)
    throw createError({ statusCode: 409, message: '账户已被其他操作更新，请关闭弹窗后刷新重试' })
}

export function listAdminUsers(query: Record<string, unknown>): AdminUserList {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : ''
  const role = query.role || 'all'
  const status = query.status || 'all'
  if (!['all', 'admin', 'user'].includes(String(role)) || !['all', 'enabled', 'disabled'].includes(String(status)))
    throw createError({ statusCode: 400, message: '用户筛选条件不正确' })
  const page = Math.max(1, Math.floor(Number(query.page) || 1))
  const pageSize = Math.max(1, Math.min(100, Math.floor(Number(query.pageSize) || 20)))
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(pageSize) || !Number.isSafeInteger((page - 1) * pageSize))
    throw createError({ statusCode: 400, message: '分页参数不正确' })
  const clauses: string[] = []
  const parameters: (string | number)[] = []
  if (search) {
    clauses.push("(username LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!' OR CAST(id AS TEXT) = ?)")
    const pattern = `%${search.replace(/[!%_]/g, '!$&')}%`
    parameters.push(pattern, pattern, search)
  }
  if (role !== 'all') {
    clauses.push('role = ?')
    parameters.push(String(role))
  }
  if (status !== 'all') {
    clauses.push('disabled = ?')
    parameters.push(Number(status === 'disabled'))
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const db = getDb()
  const total = (db.prepare(`SELECT count(*) AS total FROM users ${where}`).get(...parameters) as { total: number })
    .total
  const items = db
    .prepare(`SELECT ${columns} FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...parameters, pageSize, (page - 1) * pageSize) as UserRow[]
  return { items: items.map(userFromRow), total, page, pageSize, stats: userStats() }
}

export function userStats() {
  return getDb()
    .prepare(
      `SELECT count(*) AS total,
    count(CASE WHEN role = 'admin' AND disabled = 0 THEN 1 END) AS admins,
    count(CASE WHEN disabled <> 0 THEN 1 END) AS disabled FROM users`
    )
    .get() as AdminUserList['stats']
}

export function createAdminUser(value: unknown): AdminUser {
  const input = object(value)
  const profile = draft(input)
  if (typeof input.password !== 'string' || !isValidPassword(input.password))
    throw createError({ statusCode: 400, message: '密码长度需为 8-128 位' })
  if (input.password !== input.confirmPassword) throw createError({ statusCode: 400, message: '两次输入的密码不一致' })
  return transaction(getDb(), () => {
    const user = createUser({ ...profile, password: input.password as string })
    getDb().prepare('UPDATE users SET disabled = ? WHERE id = ?').run(Number(profile.disabled), user.id)
    return userById(user.id)
  })
}

export function updateAdminUser(id: number, value: unknown, actor: AuthUser, event: H3Event): AdminUser {
  const input = object(value)
  const profile = draft(input)
  return transaction(getDb(), () => {
    const current = userById(id)
    revision(input, current)
    if (id === actor.id && (profile.disabled || profile.role !== 'admin'))
      throw createError({ statusCode: 400, message: '不能禁用当前账户或移除自己的管理员权限' })
    const db = getDb()
    if (current.role === 'admin' && !current.disabled && (profile.disabled || profile.role !== 'admin')) {
      const remaining = db
        .prepare("SELECT count(*) AS total FROM users WHERE id <> ? AND role = 'admin' AND disabled = 0")
        .get(id) as { total: number }
      if (!remaining.total) throw createError({ statusCode: 400, message: '至少需要保留一位启用的管理员' })
    }
    const taken = (text: string) =>
      db
        .prepare(
          "SELECT id FROM users WHERE id <> ? AND (username = ? COLLATE NOCASE OR (email <> '' AND email = ? COLLATE NOCASE))"
        )
        .get(id, text, text)
    if (taken(profile.username)) throw createError({ statusCode: 409, message: '用户名已被使用' })
    if (profile.email && taken(profile.email)) throw createError({ statusCode: 409, message: '邮箱已被使用' })
    const emailChanged = profile.email.toLowerCase() !== current.email.toLowerCase()
    db.prepare(
      'UPDATE users SET username = ?, email = ?, role = ?, disabled = ?, email_verified_at = ?, revision = revision + 1 WHERE id = ?'
    ).run(
      profile.username,
      profile.email,
      profile.role,
      Number(profile.disabled),
      profile.emailVerified ? new Date().toISOString() : null,
      id
    )
    if (profile.disabled || profile.disabled !== current.disabled || profile.role !== current.role || emailChanged) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(
        id,
        id === actor.id ? sessionId(event) : ''
      )
      db.prepare('DELETE FROM email_verifications WHERE user_id = ?').run(id)
    }
    return userById(id)
  })
}

export function resetAdminUserPassword(id: number, value: unknown, actor: AuthUser): AdminUser {
  const input = object(value)
  if (id === actor.id) throw createError({ statusCode: 400, message: '请在更改登录密码页面修改自己的密码' })
  if (typeof input.password !== 'string' || !isValidPassword(input.password))
    throw createError({ statusCode: 400, message: '密码长度需为 8-128 位' })
  if (input.password !== input.confirmPassword) throw createError({ statusCode: 400, message: '两次输入的密码不一致' })
  return transaction(getDb(), () => {
    revision(input, userById(id))
    setUserPassword(id, input.password as string)
    getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
    getDb().prepare('DELETE FROM email_verifications WHERE user_id = ?').run(id)
    return userById(id)
  })
}
