import { createError } from 'h3'
import nodemailer from 'nodemailer'
import { isValidEmail } from '#shared/auth'
import { defaultSmtpConfig, type SmtpConfig, type SmtpAdminSettings } from '#shared/mail'
import { getDb, transaction } from './db'

function smtpRow() {
  return getDb().prepare('SELECT body,revision FROM smtp_settings WHERE id=1').get() as
    { body: string; revision: number } | undefined
}
export function getSmtpAdminSettings(): SmtpAdminSettings {
  const row = smtpRow()
  const { password, ...config } = row ? (JSON.parse(row.body) as SmtpConfig) : defaultSmtpConfig()
  return { ...config, revision: row?.revision || 0, configured: !!row, passwordSet: !!password }
}
export function getSmtpRuntimeConfig(): SmtpConfig {
  const row = smtpRow()
  if (!row) throw createError({ statusCode: 503, message: '邮件服务尚未配置，请联系管理员' })
  return JSON.parse(row.body)
}
export function validateSmtpInput(value: unknown): SmtpConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw createError({ statusCode: 400, message: '请填写 SMTP 服务器配置' })
  const input = value as Record<string, unknown>
  const text = (value: unknown, max: number, trim = true) => {
    if (typeof value !== 'string' || value.length > max || /[\r\n\0]/.test(value))
      throw createError({ statusCode: 400, message: '请检查 SMTP 配置格式及长度' })
    return trim ? value.trim() : value
  }
  const host = text(input.host, 253)
  if (!host || !/^[\w.[\]:-]+$/.test(host))
    throw createError({ statusCode: 400, message: '请填写 SMTP 服务器地址，不包含协议或路径' })
  const port = input.port
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535)
    throw createError({ statusCode: 400, message: 'SMTP 端口需为 1–65535' })
  const security = input.security
  if (security !== 'starttls' && security !== 'tls' && security !== 'none')
    throw createError({ statusCode: 400, message: '请选择 SMTP 加密方式' })
  const username = text(input.username ?? '', 254)
  const saved = smtpRow() ? getSmtpRuntimeConfig() : null
  const unchanged =
    saved && saved.host === host && saved.port === port && saved.security === security && saved.username === username
  const password = text(input.password ?? '', 500, false) || (unchanged ? saved.password : '')
  if (username && !password) throw createError({ statusCode: 400, message: '请填写 SMTP 登录密码或授权码' })
  const fromEmail = text(input.fromEmail, 254)
  if (!isValidEmail(fromEmail)) throw createError({ statusCode: 400, message: '请填写有效的发件邮箱' })
  return {
    host,
    port,
    security,
    username,
    password: username ? password : '',
    fromEmail,
    fromName: text(input.fromName ?? '', 100) || 'MareCraft'
  }
}
function transport(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.security === 'tls',
    requireTLS: config.security === 'starttls',
    ignoreTLS: config.security === 'none',
    ...(config.username ? { auth: { user: config.username, pass: config.password } } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true
  })
}
export async function verifySmtpConnection(config: SmtpConfig) {
  const mailer = transport(config)
  try {
    await mailer.verify()
  } catch {
    throw createError({ statusCode: 502, message: 'SMTP 连接失败，请检查服务器、端口、加密方式和登录凭据' })
  } finally {
    mailer.close()
  }
}
export function writeSmtpSettings(config: SmtpConfig) {
  getDb()
    .prepare(
      'INSERT INTO smtp_settings(id,body,revision) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=smtp_settings.revision+1'
    )
    .run(JSON.stringify(config))
}
export async function saveSmtpSettings(value: unknown) {
  const input = value as Record<string, unknown>
  if (!input || typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0)
    throw createError({ statusCode: 400, message: 'SMTP 设置版本不正确' })
  const config = validateSmtpInput(input)
  await verifySmtpConnection(config)
  return transaction(getDb(), () => {
    if (getSmtpAdminSettings().revision !== input.revision)
      throw createError({ statusCode: 409, message: 'SMTP 设置已更新，请刷新后重试' })
    writeSmtpSettings(config)
    return getSmtpAdminSettings()
  })
}
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
export async function sendVerificationMail(email: string, code: string, locale: string) {
  const config = getSmtpRuntimeConfig()
  const mailer = transport(config)
  const en = locale === 'en'
  const subject = en ? 'Verify your email address' : '验证你的邮箱地址'
  const intro = en ? 'Use this code to verify your email address:' : '请使用以下验证码验证你的邮箱地址：'
  const note = en
    ? 'This code expires in 10 minutes. If you did not request it, you can ignore this message.'
    : '验证码 10 分钟内有效。如果这不是你的操作，请忽略此邮件。'
  try {
    const result = await mailer.sendMail({
      from: { name: config.fromName, address: config.fromEmail },
      to: email,
      subject: `${config.fromName} · ${subject}`,
      text: `${intro}\n\n${code}\n\n${note}`,
      html: `<div lang="${en ? 'en' : 'zh-CN'}" style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:32px"><h1 style="font-size:24px">${escapeHtml(config.fromName)}</h1><p>${intro}</p><p style="font-size:32px;font-weight:600;letter-spacing:8px">${code}</p><p style="color:#666">${note}</p></div>`
    })
    if (!result.accepted?.length) throw new Error('Recipient rejected')
  } catch {
    throw createError({ statusCode: 502, message: '验证邮件发送失败，请稍后重试或联系管理员' })
  } finally {
    mailer.close()
  }
}
