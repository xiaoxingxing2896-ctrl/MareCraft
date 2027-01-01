import type { APIRoute } from 'astro';
import { runtimeEnv, isTestMode } from '../../../lib/env';
import { hashPassword } from '../../../lib/auth/password';
import {
  emailCodeMessage,
  issueEmailCode,
} from '../../../lib/auth/email-codes';
import { deliverEmail, isEmailConfigured } from '../../../lib/email';
import { consumeRateLimit, requestIp } from '../../../lib/rate-limit';
import {
  normalizeEmail,
  normalizeUsername,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../../../lib/auth/validation';
import {
  errorResponse,
  errorMessage,
  isHtmlRequest,
  json,
  readFields,
  stringField,
} from '../../../lib/http';
import type { Role } from '../../../lib/auth/types';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const email = normalizeEmail(stringField(fields, 'email'));
  const username = normalizeUsername(stringField(fields, 'username'));
  const password = stringField(fields, 'password');
  const ip = requestIp(context.request);
  const limit = await consumeRateLimit(`register:${ip}`, 20, 3600);
  if (!limit.allowed) {
    if (html) return context.redirect('/account/register?error=rate_limited', 303);
    return errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const errors: Record<string, string> = {};
  if (!validateEmail(email)) errors.email = '请输入有效邮箱。';
  if (!validateUsername(username)) errors.username = '用户名需为 3–24 位字母、数字、下划线、连字符或中文。';
  if (!validatePassword(password)) errors.password = '密码至少 8 位，且需包含大小写字母和数字。';

  const back = (code: string) =>
    context.redirect(`/account/register?error=${encodeURIComponent(code)}`, 303);
  const fail = (
    status: number,
    code: 'invalid_input' | 'email_taken' | 'username_taken' | 'server_error',
  ) => {
    if (html) return back(code);
    return errorResponse(status, code, errorMessage(code), errors);
  };

  if (Object.keys(errors).length > 0) return fail(422, 'invalid_input');
  if (!isTestMode() && !isEmailConfigured()) {
    return errorResponse(503, 'server_error', '邮件服务未配置，暂时无法注册；请联系管理员配置 RESEND_API_KEY 与 EMAIL_FROM。');
  }

  try {
    const db = runtimeEnv.DB;
    const existing = await db
      .prepare('SELECT email, username FROM users WHERE email = ? OR username = ?')
      .bind(email, username)
      .first<{ email: string; username: string }>();
    if (existing) {
      if (existing.email.toLowerCase() === email) return fail(409, 'email_taken');
      return fail(409, 'username_taken');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    await db
      .prepare(
        `INSERT INTO users (id, email, username, password_hash, role, email_verified, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 0, 0, ?, ?)`,
      )
      .bind(id, email, username, passwordHash, now, now)
      .run();

    let code: string;
    try {
      const issued = await issueEmailCode(db, id, 'verify_email');
      code = issued.code;
      const mail = emailCodeMessage('verify_email', issued.code);
      const delivery = await deliverEmail({ to: email, ...mail });
      if (!delivery.ok) {
        await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
        if (html) return context.redirect('/account/register?error=email_unavailable', 303);
        return errorResponse(503, 'server_error', delivery.message);
      }
    } catch (error) {
      console.error('Verification email issue failed', error);
      await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
      throw error;
    }

    const user = {
      id,
      email,
      username,
      role: 'user' as Role,
      emailVerified: false,
    };
    if (html) {
      return context.redirect(
        `/account/verify-email?email=${encodeURIComponent(email)}&sent=1`,
        303,
      );
    }
    return json(
      {
        user,
        verification: {
          required: true,
          expiresInSeconds: 600,
          testMode: isTestMode(),
          ...(isTestMode() ? { testCode: code } : {}),
        },
      },
      201,
    );
  } catch (error) {
    console.error('Registration failed', error);
    return fail(500, 'server_error');
  }
};
