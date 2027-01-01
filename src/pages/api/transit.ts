import type { APIRoute } from 'astro';
import { hasRole, validateCsrf } from '../../lib/auth/guards';
import { errorResponse, json } from '../../lib/http';
import { getTransitDocument, saveTransitDocument } from '../../lib/transit-store';

function responseFromStored(stored: Awaited<ReturnType<typeof getTransitDocument>>, status = 200) {
  return json(
    {
      document: stored.document,
      version: stored.version,
      updatedAt: stored.updatedAt,
      updatedBy: stored.updatedBy,
    },
    status,
  );
}

export const GET: APIRoute = async () => {
  try {
    return responseFromStored(await getTransitDocument());
  } catch (error) {
    console.error('Transit read failed', error);
    return errorResponse(500, 'server_error', '交通数据暂时不可用。');
  }
};

export const PUT: APIRoute = async (context) => {
  const user = context.locals.user;
  if (!user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(user.role, ['admin', 'owner'])) {
    return errorResponse(403, 'forbidden', '只有管理员与所有者可以维护交通图。');
  }
  const token = context.request.headers.get('x-csrf-token') ?? '';
  if (!validateCsrf(context, token)) {
    return errorResponse(403, 'csrf', '操作已过期，请刷新页面后再试。');
  }

  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return errorResponse(400, 'invalid_input', '请提交有效的 JSON。');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return errorResponse(400, 'invalid_input', '请提交有效的 JSON。');
  }
  const record = body as Record<string, unknown>;
  const version = record.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    return errorResponse(422, 'invalid_input', '数据版本必须是非负整数。');
  }

  try {
    const result = await saveTransitDocument({ version, data: record.data }, user);
    if (result.status === 'invalid') {
      return json(
        { error: { code: 'invalid_input', message: '交通数据校验失败。', errors: result.errors } },
        422,
      );
    }
    if (result.status === 'conflict') {
      return errorResponse(
        409,
        'conflict',
        '保存冲突：服务器已有更新版本，请刷新后重试。',
        { currentVersion: String(result.currentVersion) },
      );
    }
    return responseFromStored(result.stored);
  } catch (error) {
    console.error('Transit save failed', error);
    return errorResponse(500, 'server_error', '交通数据保存失败。');
  }
};
