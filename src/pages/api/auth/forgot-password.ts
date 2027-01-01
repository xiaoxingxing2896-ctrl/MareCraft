import type { APIRoute } from 'astro';
import { isTestMode, runtimeEnv } from '../../../lib/env';
import {
  emailCodeMessage,
  invalidateEmailCodes,
  issueEmailCode,
} from '../../../lib/auth/email-codes';
import { deliverEmail, isEmailConfigured } from '../../../lib/email';
import {
  errorResponse,
  errorMessage,
  isHtmlRequest,
  json,
  readFields,
  stringField,
} from '../../../lib/http';
import { normalizeEmail, validateEmail } from '../../../lib/auth/validation';
import { consumeRateLimit, requestIp } from '../../../lib/rate-limit';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const email = normalizeEmail(stringField(fields, 'email'));
  const ip = requestIp(context.request);
  const ipLimit = await consumeRateLimit(`forgot-ip:${ip}`, 30, 900);
  const emailLimit = await consumeRateLimit(`forgot:${email}:${ip}`, 5, 900);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    if (html) return context.redirect('/account/forgot-password?error=rate_limited', 303);
    return errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const back = (error: string) =>
    context.redirect(`/account/forgot-password?error=${error}`, 303);
  if (!validateEmail(email)) {
    if (html) return back('invalid_input');
    return errorResponse(422, 'invalid_input', '请输入有效邮箱。');
  }
  if (!isTestMode() && !isEmailConfigured()) {
    if (html) return back('email_unavailable');
    return errorResponse(
      503,
      'server_error',
      '邮件服务未配置，请联系管理员配置 RESEND_API_KEY 与 EMAIL_FROM。',
    );
  }

  const sent = () => {
    if (html) {
      return context.redirect(
        `/account/forgot-password?email=${encodeURIComponent(email)}&sent=1`,
        303,
      );
    }
    return json({ ok: true, sent: true });
  };

  try {
    const db = runtimeEnv.DB;
    const user = await db
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string }>();
    if (!user) return sent();

    const issued = await issueEmailCode(db, user.id, 'reset_password');
    const delivery = await deliverEmail({ to: email, ...emailCodeMessage('reset_password', issued.code) });
    if (!delivery.ok) {
      await invalidateEmailCodes(db, user.id, 'reset_password');
      if (html) return back('email_unavailable');
      return errorResponse(503, 'server_error', delivery.message);
    }
    if (html) {
      return context.redirect(
        `/account/forgot-password?email=${encodeURIComponent(email)}&sent=1`,
        303,
      );
    }
    return json({
      ok: true,
      sent: true,
      expiresInSeconds: issued.expiresInSeconds,
      ...(isTestMode() ? { testMode: true, testCode: issued.code } : {}),
    });
  } catch (error) {
    console.error('Password reset request failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '重置验证码发送失败，请稍后重试。');
  }
};
