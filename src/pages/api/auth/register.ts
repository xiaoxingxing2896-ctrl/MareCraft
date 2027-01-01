import type { APIRoute } from 'astro';
import { runtimeEnv, isTestMode } from '../../../lib/env';
import { hashPassword } from '../../../lib/auth/password';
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
    const verified = isTestMode() ? 1 : 0;
    await db
      .prepare(
        `INSERT INTO users (id, email, username, password_hash, role, email_verified, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', ?, 0, ?, ?)`,
      )
      .bind(id, email, username, passwordHash, verified, now, now)
      .run();

    const user = {
      id,
      email,
      username,
      role: 'user' as Role,
      emailVerified: verified === 1,
    };
    if (html) return context.redirect('/account/login?registered=1', 303);
    return json({ user }, 201);
  } catch (error) {
    console.error('Registration failed', error);
    return fail(500, 'server_error');
  }
};

