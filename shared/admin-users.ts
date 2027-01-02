import type { AuthUser, UserRole } from './auth'

export interface AdminUser extends AuthUser {
  disabled: boolean
  revision: number
}

export interface AdminUserList {
  items: AdminUser[]
  total: number
  page: number
  pageSize: number
  stats: { total: number; admins: number; disabled: number }
}

export interface AdminUserDraft {
  username: string
  email: string
  role: UserRole
  disabled: boolean
  emailVerified: boolean
}
