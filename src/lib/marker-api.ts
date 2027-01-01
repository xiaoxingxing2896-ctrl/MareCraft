import type { APIContext } from 'astro';
import { validateCsrf } from './auth/guards';
import { errorResponse } from './http';

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return null;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Shared gate for marker writes: an authenticated session, then a CSRF token
 * checked in constant time. Returns a response that should be sent immediately
 * when the request is not allowed.
 */
export function requireMarkerWriteAccess(context: APIContext): Response | null {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  const token = context.request.headers.get('x-csrf-token') ?? '';
  if (!validateCsrf(context, token)) {
    return errorResponse(403, 'csrf', '操作已过期，请刷新页面后再试。');
  }
  return null;
}

export function invalidJsonResponse(): Response {
  return errorResponse(400, 'invalid_input', '请提交有效的 JSON 对象。');
}

export function markerNotFound(): Response {
  return errorResponse(404, 'not_found', '标注不存在。');
}

export function markerForbidden(): Response {
  return errorResponse(403, 'forbidden', '你没有权限修改这条标注。');
}
