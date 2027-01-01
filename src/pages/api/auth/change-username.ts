import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { csrfTokenFromRequest, validateCsrf } from '../../../lib/auth/guards';
import { verifyPassword } from '../../../lib/auth/password';
import {
  normalizeUsername,
  validateUsername,
} from '../../../lib/auth/validation';
import {
  errorMessage,
  errorResponse,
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
  const user = context.locals.user;
  const session = context.locals.session;
  if (!user || !session) {
    return html
      ? context.redirect('/account/login?redirect=/account', 303)
      : errorResponse(401, 'unauthorized', '请先登录。');
  }
  const token = csrfTokenFromRequest(context.request, fields);
  if (!validateCsrf(context, token)) {
    return html
      ? context.redirect('/account?error=csrf', 303)
      : errorResponse(403, 'csrf', errorMessage('csrf'));
  }
  const limit = await consumeRateLimit(`account-change:${user.id}:${requestIp(context.request)}`, 20, 900);
  if (!limit.allowed) {
    return html
      ? context.redirect('/account?error=rate_limited', 303)
      : errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const username = normalizeUsername(stringField(fields, 'username'));
  const currentPassword = stringField(fields, 'currentPassword');
  const back = (code: string) => context.redirect(`/account?error=${code}`, 303);
  if (!validateUsername(username)) {
    if (html) return back('invalid_input');
    return errorResponse(422, 'invalid_input', '用户名需为 3–24 位字母、数字、下划线、连字符或中文。');
  }
  if (currentPassword.length === 0) {
    if (html) return back('current_password');
    return errorResponse(422, 'invalid_input', '请输入当前密码。');
  }

  try {
    const db = runtimeEnv.DB;
    const row = await db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .bind(user.id)
      .first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      if (html) return back('current_password');
      return errorResponse(403, 'invalid_credentials', '当前密码不正确。');
    }
    if (username !== user.username) {
      const owner = await db
        .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE')
        .bind(username)
        .first<{ id: string }>();
      if (owner && owner.id !== user.id) {
        if (html) return back('username_taken');
        return errorResponse(409, 'username_taken', errorMessage('username_taken'));
      }
      try {
        await db
          .prepare('UPDATE users SET username = ?, updated_at = ? WHERE id = ?')
          .bind(username, new Date().toISOString(), user.id)
          .run();
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.includes('UNIQUE')) {
          if (html) return back('username_taken');
          return errorResponse(409, 'username_taken', errorMessage('username_taken'));
        }
        throw error;
      }
    }
    if (html) return context.redirect('/account?updated=username', 303);
    return json({
      user: {
        id: user.id,
        email: user.email,
        username,
        role: user.role,
        emailVerified: user.emailVerified,
      },
    });
  } catch (error) {
    console.error('Username change failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '用户名修改失败，请稍后重试。');
  }
};
