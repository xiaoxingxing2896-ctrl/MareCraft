import { isTestMode } from '../env';
import { constantTimeEqual, sha256Hex } from './session';

export const EMAIL_CODE_TTL_SECONDS = 600;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const TEST_EMAIL_CODE = '000000';

export type EmailCodePurpose = 'verify_email' | 'reset_password';

export function generateEmailCode(): string {
  if (isTestMode()) return TEST_EMAIL_CODE;
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(value).padStart(6, '0');
}

export async function codeHash(purpose: EmailCodePurpose, userId: string, code: string): Promise<string> {
  return sha256Hex(`${purpose}:${userId}:${code}`);
}

export async function issueEmailCode(
  db: D1Database,
  userId: string,
  purpose: EmailCodePurpose,
): Promise<{ code: string; expiresAt: string; expiresInSeconds: number }> {
  const code = generateEmailCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_SECONDS * 1000).toISOString();
  const hash = await codeHash(purpose, userId, code);
  await db.batch([
    db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL').bind(userId, purpose),
    db
      .prepare(
        `INSERT INTO email_codes (id, user_id, purpose, code_hash, expires_at, attempts, consumed_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`,
      )
      .bind(crypto.randomUUID(), userId, purpose, hash, expiresAt, now.toISOString()),
  ]);
  return { code, expiresAt, expiresInSeconds: EMAIL_CODE_TTL_SECONDS };
}

export async function verifyEmailCode(
  db: D1Database,
  userId: string,
  purpose: EmailCodePurpose,
  code: string,
): Promise<{ ok: true } | { ok: false }> {
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT id, code_hash, expires_at, attempts
       FROM email_codes
       WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(userId, purpose)
    .first<{ id: string; code_hash: string; expires_at: string; attempts: number }>();
  if (!row || row.expires_at <= now || row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) return { ok: false };
  const candidate = await codeHash(purpose, userId, code);
  if (!constantTimeEqual(candidate, row.code_hash)) {
    await db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
    return { ok: false };
  }
  // Consume conditionally so two concurrent requests cannot reuse one code.
  const consumed = await db
    .prepare(
      `UPDATE email_codes
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < ?`,
    )
    .bind(now, row.id, now, EMAIL_CODE_MAX_ATTEMPTS)
    .run();
  if ((consumed.meta?.changes ?? 0) !== 1) return { ok: false };
  return { ok: true };
}

export async function invalidateEmailCodes(
  db: D1Database,
  userId: string,
  purpose: EmailCodePurpose,
): Promise<void> {
  await db
    .prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL')
    .bind(userId, purpose)
    .run();
}

export function emailCodeMessage(purpose: EmailCodePurpose, code: string): { subject: string; text: string; html: string } {
  const label = purpose === 'verify_email' ? '邮箱验证' : '重置密码';
  const action = purpose === 'verify_email' ? '验证邮箱' : '重置密码';
  return {
    subject: `MareCraft ${label}验证码`,
    text: `你的 MareCraft ${label}验证码是 ${code}，10 分钟内有效。请勿把验证码告诉他人。`,
    html: `<p>你的 MareCraft ${label}验证码是 <strong>${code}</strong>，10 分钟内有效。</p><p>请前往网站${action}页面填写。请勿把验证码告诉他人。</p>`,
  };
}
