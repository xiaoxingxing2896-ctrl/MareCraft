import { defineMiddleware } from 'astro:middleware';
import { runtimeEnv } from './lib/env';
import { authenticateSession, SESSION_COOKIE } from './lib/auth/session';

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.user = null;
  context.locals.session = null;

  const token = context.cookies.get(SESSION_COOKIE)?.value;
  if (token && token.length <= 200) {
    try {
      const result = await authenticateSession(runtimeEnv.DB, token);
      if (result) {
        context.locals.user = result.user;
        context.locals.session = result.session;
      }
    } catch (error) {
      console.error('Session lookup failed', error);
    }
  }

  const response = await next();
  const headers = response.headers;

  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
  if (!headers.has('x-frame-options')) headers.set('x-frame-options', 'DENY');
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (!headers.has('permissions-policy')) {
    headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  }
  if (import.meta.env.PROD && !headers.has('content-security-policy')) {
    headers.set('content-security-policy', CSP);
  }
  if (context.url.protocol === 'https:' && !headers.has('strict-transport-security')) {
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }

  const pathname = context.url.pathname;
  const isApi = pathname.startsWith('/api/');
  const isHtml = headers.get('content-type')?.includes('text/html') ?? false;
  if (!headers.has('cache-control') && (isApi || isHtml)) {
    headers.set('cache-control', 'private, no-store');
  }
  if (isHtml && !headers.has('vary')) headers.set('vary', 'Cookie');

  return response;
});
