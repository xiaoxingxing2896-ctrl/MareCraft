import type { APIRoute } from 'astro';
import { errorResponse, json } from '../../../lib/http';

export const GET: APIRoute = async (context) => {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  return json({
    user: context.locals.user,
    csrfToken: context.locals.session.csrfToken,
  });
};
