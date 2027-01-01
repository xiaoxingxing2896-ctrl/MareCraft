import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { verifyPassword } from '../../../lib/auth/password';
import {
  createSession,
  deleteSession,
  isSecureRequest,
  sessionCookieOptions,
  SESSION_COOKIE,
} from '../../../lib/auth/session';
import { normalizeEmail, validateEmail } from '../../../lib/auth/validation';
import type { Role } from '../../../lib/auth/types';
import {
  errorMessage,
  errorResponse,
  isHtmlRequest,
  json,
  readFields,
  safeNextPath,
  stringField,
} from '../../../lib/http';
import { consumeRateLimit, requestIp } from '../../../lib/rate-limit';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const email = normalizeEmail(stringField(fields, 'email'));
  const password = stringField(fields, 'password');
  const next = safeNextPath(stringField(fields, 'redirect'), '/account');
  const ip = requestIp(context.request);
  const ipLimit = await consumeRateLimit(`login-ip:${ip}`, 300, 900);
  const emailLimit = await consumeRateLimit(`login:${email}:${ip}`, 20, 900);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    if (html) return context.redirect('/account/login?error=rate_limited', 303);
    return errorResponse(429, 'rate_limited', errorMessage('rate_limited'));
  }

  const fail = (status: number, code: 'invalid_credentials' | 'email_not_verified' | 'invalid_input' | 'server_error') => {
    if (html) {
      const emailParam =
        code === 'email_not_verified' && email
          ? `&email=${encodeURIComponent(email)}`
          : '';
      return context.redirect(
        `/account/login?error=${encodeURIComponent(code)}${emailParam}`,
        303,
      );
    }
    return errorResponse(status, code, errorMessage(code));
  };

  if (!validateEmail(email) || password.length === 0) {
    return fail(422, 'invalid_input');
  }

  try {
    const db = runtimeEnv.DB;
    const row = await db
      .prepare('SELECT id, email, username, password_hash, role, email_verified FROM users WHERE email = ?')
      .bind(email)
      .first<{
        id: string;
        email: string;
        username: string;
        password_hash: string;
        role: Role;
        email_verified: number;
      }>();

    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return fail(401, 'invalid_credentials');
    }
    if (row.email_verified !== 1) return fail(403, 'email_not_verified');

    if (context.locals.session) {
      await deleteSession(db, context.locals.session.tokenHash);
    }
    const { token, session } = await createSession(db, row.id);
    context.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(isSecureRequest(context.url)));

    const user = {
      id: row.id,
      email: row.email,
      username: row.username,
      role: row.role,
      emailVerified: true,
    };
    if (html) return context.redirect(next, 303);
    return json({ user, csrfToken: session.csrfToken });
  } catch (error) {
    console.error('Login failed', error);
    return fail(500, 'server_error');
  }
};
