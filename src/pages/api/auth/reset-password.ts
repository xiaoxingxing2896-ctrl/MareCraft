import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { hashPassword } from '../../../lib/auth/password';
import { verifyEmailCode } from '../../../lib/auth/email-codes';
import { deleteAllSessions } from '../../../lib/auth/session';
import {
  normalizeEmail,
  validateEmail,
  validatePassword,
} from '../../../lib/auth/validation';
import {
  errorResponse,
  errorMessage,
  isHtmlRequest,
  json,
  readFields,
  stringField,
} from '../../../lib/http';
import { consumeRateLimit, requestIp } from '../../../lib/rate-limit';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const email = normalizeEmail(stringField(fields, 'email'));
  const code = stringField(fields, 'code').trim();
  const password = stringField(fields, 'password');
  const ip = requestIp(context.request);
  const ipLimit = await consumeRateLimit(`reset-ip:${ip}`, 60, 900);
  const emailLimit = await consumeRateLimit(`reset:${email}:${ip}`, 10, 900);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    if (html) {
      return context.redirect(
        `/account/reset-password?email=${encodeURIComponent(email)}&error=rate_limited`,
        303,
      );
    }
    return errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const back = (error: string) =>
    context.redirect(
      `/account/reset-password?email=${encodeURIComponent(email)}&error=${error}`,
      303,
    );
  if (!validateEmail(email) || !/^\d{6}$/.test(code) || !validatePassword(password)) {
    if (html) return back('invalid_input');
    return errorResponse(
      422,
      'invalid_input',
      '请输入有效邮箱、6 位重置验证码，以及至少 8 位且含大小写字母和数字的新密码。',
    );
  }

  try {
    const db = runtimeEnv.DB;
    const user = await db
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string }>();
    if (!user) {
      if (html) return back('invalid_code');
      return errorResponse(422, 'invalid_input', '重置验证码无效或已过期。');
    }
    const verified = await verifyEmailCode(db, user.id, 'reset_password', code);
    if (!verified.ok) {
      if (html) return back('invalid_code');
      return errorResponse(422, 'invalid_input', '重置验证码无效或已过期。');
    }
    const passwordHash = await hashPassword(password);
    await db
      .prepare(
        'UPDATE users SET password_hash = ?, email_verified = 1, updated_at = ? WHERE id = ?',
      )
      .bind(passwordHash, new Date().toISOString(), user.id)
      .run();
    await deleteAllSessions(db, user.id);
    if (html) {
      return context.redirect(
        `/account/login?reset=1&email=${encodeURIComponent(email)}`,
        303,
      );
    }
    return json({ ok: true });
  } catch (error) {
    console.error('Password reset failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '密码重置失败，请稍后重试。');
  }
};
