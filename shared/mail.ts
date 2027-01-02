export type SmtpSecurity = 'starttls' | 'tls' | 'none'
export interface SmtpConfig {
  host: string
  port: number
  security: SmtpSecurity
  username: string
  password: string
  fromEmail: string
  fromName: string
}
export interface SmtpAdminSettings extends Omit<SmtpConfig, 'password'> {
  revision: number
  configured: boolean
  passwordSet: boolean
}
export type SmtpInput = Omit<SmtpConfig, 'password'> & { password?: string; revision?: number }
export function defaultSmtpConfig(): SmtpConfig {
  return {
    host: '',
    port: 587,
    security: 'starttls',
    username: '',
    password: '',
    fromEmail: '',
    fromName: 'MareCraft'
  }
}
