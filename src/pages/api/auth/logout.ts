import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { deleteSession, SESSION_COOKIE } from '../../../lib/auth/session';
import { csrfTokenFromRequest, validateCsrf } from '../../../lib/auth/guards';
import { errorMessage, errorResponse, isHtmlRequest, json, readFields } from '../../../lib/http';

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const csrfToken = csrfTokenFromRequest(context.request, fields);

  if (context.locals.session) {
    if (!validateCsrf(context, csrfToken)) {
      if (html) return context.redirect('/account?error=csrf', 303);
      return errorResponse(403, 'csrf', errorMessage('csrf'));
    }
    await deleteSession(runtimeEnv.DB, context.locals.session.tokenHash);
  }

  context.cookies.delete(SESSION_COOKIE, { path: '/' });
  if (html) return context.redirect('/', 303);
  return json({ ok: true });
};

