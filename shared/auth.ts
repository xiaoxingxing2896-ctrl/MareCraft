import type { OAuthProviderId } from './oauth'

export type UserRole = 'admin' | 'user'

export interface AuthUser {
  id: number
  username: string
  email: string
  emailVerified: boolean
  avatar: string
  hasPassword?: boolean
  role: UserRole
  createdAt: string
  lastLoginAt: string | null
}

export interface AuthState {
  initialized: boolean
  emailVerification: boolean
  providers: Record<OAuthProviderId, boolean>
  user: AuthUser | null
}

export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 128
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024
export const EMAIL_CODE_TTL_SECONDS = 600
export const EMAIL_CODE_COOLDOWN_SECONDS = 60
export const emailCodePattern = /^\d{6}$/

export const userNamePattern = /^[a-zA-Z0-9_-]{3,20}$/
export const emailPattern = /^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

export const isValidUsername = (value: string) => userNamePattern.test(value)
export const isValidEmail = (value: string) => value.length <= 254 && emailPattern.test(value)
export const isValidPassword = (value: string) =>
  value.length >= MIN_PASSWORD_LENGTH && value.length <= MAX_PASSWORD_LENGTH
