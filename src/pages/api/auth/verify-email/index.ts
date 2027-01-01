import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { verifyEmailCode } from '../../../../lib/auth/email-codes';
import { errorResponse, errorMessage, isHtmlRequest, json, readFields, stringField } from '../../../../lib/http';
import { normalizeEmail, validateEmail } from '../../../../lib/auth/validation';
import { consumeRateLimit, requestIp } from '../../../../lib/rate-limit';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const email = normalizeEmail(stringField(fields, 'email'));
  const code = stringField(fields, 'code').trim();
  const ip = requestIp(context.request);
  const ipLimit = await consumeRateLimit(`verify-ip:${ip}`, 60, 900);
  const emailLimit = await consumeRateLimit(`verify:${email}:${ip}`, 10, 900);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    if (html) {
      return context.redirect(
        `/account/verify-email?email=${encodeURIComponent(email)}&error=rate_limited`,
        303,
      );
    }
    return errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const back = (error: string) =>
    context.redirect(`/account/verify-email?email=${encodeURIComponent(email)}&error=${error}`, 303);
  if (!validateEmail(email) || !/^\d{6}$/.test(code)) {
    if (html) return back('invalid_input');
    return errorResponse(422, 'invalid_input', '请输入有效邮箱和 6 位验证码。');
  }

  try {
    const db = runtimeEnv.DB;
    const user = await db
      .prepare('SELECT id, email_verified FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string; email_verified: number }>();
    if (!user) {
      if (html) return back('invalid_code');
      return errorResponse(422, 'invalid_input', '验证码无效或已过期。');
    }
    if (user.email_verified === 1) {
      if (html) return context.redirect('/account/login?verified=1', 303);
      return json({ verified: true, alreadyVerified: true });
    }
    const verified = await verifyEmailCode(db, user.id, 'verify_email', code);
    if (!verified.ok) {
      if (html) return back('invalid_code');
      return errorResponse(422, 'invalid_input', '验证码无效或已过期。');
    }
    await db
      .prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), user.id)
      .run();
    if (html) {
      return context.redirect(`/account/login?verified=1&email=${encodeURIComponent(email)}`, 303);
    }
    return json({ verified: true });
  } catch (error) {
    console.error('Email verification failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '邮箱验证失败，请稍后重试。');
  }
};
