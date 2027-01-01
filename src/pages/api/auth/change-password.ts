import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { csrfTokenFromRequest, validateCsrf } from '../../../lib/auth/guards';
import { hashPassword, verifyPassword } from '../../../lib/auth/password';
import { deleteOtherSessions } from '../../../lib/auth/session';
import { validatePassword } from '../../../lib/auth/validation';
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

  const currentPassword = stringField(fields, 'currentPassword');
  const newPassword = stringField(fields, 'newPassword');
  const back = (code: string) => context.redirect(`/account?error=${code}`, 303);
  if (currentPassword.length === 0) {
    if (html) return back('current_password');
    return errorResponse(422, 'invalid_input', '请输入当前密码。');
  }
  if (
    !validatePassword(newPassword) ||
    newPassword.length < 8 ||
    newPassword.length > 128 ||
    !/[a-z]/.test(newPassword) ||
    !/[A-Z]/.test(newPassword) ||
    !/\d/.test(newPassword)
  ) {
    if (html) return back('invalid_input');
    return errorResponse(422, 'invalid_input', '新密码至少 8 位，且需包含大写字母、小写字母和数字。');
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
    if (newPassword === currentPassword) {
      if (html) return back('password_same');
      return errorResponse(422, 'invalid_input', '新密码不能与当前密码相同。');
    }
    const passwordHash = await hashPassword(newPassword);
    await db
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(passwordHash, new Date().toISOString(), user.id)
      .run();
    await deleteOtherSessions(db, user.id, session.tokenHash);
    if (html) return context.redirect('/account?updated=password', 303);
    return json({ ok: true, otherSessionsRevoked: true });
  } catch (error) {
    console.error('Password change failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '密码修改失败，请稍后重试。');
  }
};
