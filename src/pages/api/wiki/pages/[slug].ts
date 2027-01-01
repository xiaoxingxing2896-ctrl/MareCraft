import type { APIContext, APIRoute } from 'astro';
import { errorResponse, isHtmlRequest, json } from '../../../../lib/http';
import {
  pageInputFromData,
  readWikiPayload,
  requireWikiWriteAccess,
  type WikiPayload,
} from '../../../../lib/wiki-api';
import {
  conflictCount,
  deleteWikiPage,
  findWikiPage,
  updateWikiPage,
} from '../../../../lib/wiki-store';
import { validateWikiPageInput } from '../../../../lib/wiki-validation';

function versionFrom(value: unknown): number | null {
  const version = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(version) && version >= 1 ? version : null;
}

export const GET: APIRoute = async ({ params }) => {
  const slug = params.slug;
  if (!slug) return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
  try {
    const page = await findWikiPage(slug);
    if (!page) return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
    return json({ page });
  } catch (error) {
    console.error('Wiki page read failed', error);
    return errorResponse(500, 'server_error', 'Wiki 页面暂时不可用。');
  }
};

async function handleUpdate(
  context: APIContext,
  payload: WikiPayload,
  wantsHtml: boolean,
): Promise<Response> {
  const slug = context.params.slug;
  if (!slug) return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
  const denied = requireWikiWriteAccess(context, payload.token);
  if (denied) return denied;
  const version = versionFrom(payload.data.version);
  if (!version) {
    return errorResponse(422, 'invalid_input', '缺少有效的版本号。');
  }
  const mapped = pageInputFromData(payload.data);
  if (mapped.slug === undefined || mapped.slug === null || mapped.slug === '') mapped.slug = slug;
  const validation = validateWikiPageInput(mapped);
  if (!validation.value) {
    if (wantsHtml) return context.redirect(`/wiki/edit/${encodeURIComponent(slug)}?error=validation`, 303);
    return errorResponse(422, 'invalid_input', '请检查 Wiki 页面内容。', validation.errors);
  }
  try {
    const result = await updateWikiPage(slug, validation.value, version);
    if (result.status !== 'ok') {
      if (result.status === 'not_found') return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
      if (wantsHtml) return context.redirect(`/wiki/edit/${encodeURIComponent(slug)}?error=conflict`, 303);
      return errorResponse(409, 'conflict', '保存冲突：页面已被更新，请刷新、合并或重新编辑。', {
        currentVersion: String(result.currentVersion ?? version),
      });
    }
    if (wantsHtml) return context.redirect(`/wiki/edit/${encodeURIComponent(slug)}?saved=1`, 303);
    return json({ page: result.page });
  } catch (error) {
    console.error('Wiki page update failed', error);
    return errorResponse(500, 'server_error', 'Wiki 页面保存失败。');
  }
}

async function handleDelete(
  context: APIContext,
  token: string,
  version: number | null,
  wantsHtml: boolean,
): Promise<Response> {
  const slug = context.params.slug;
  if (!slug) return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
  const denied = requireWikiWriteAccess(context, token);
  if (denied) return denied;
  if (!version) return errorResponse(422, 'invalid_input', '缺少有效的版本号。');
  try {
    const page = await findWikiPage(slug);
    if (!page) return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
    if (page.version !== version) {
      return errorResponse(409, 'conflict', '删除冲突：页面已被更新，请刷新后再试。', {
        currentVersion: String(page.version),
      });
    }
    const references = await conflictCount({ pageSlug: slug });
    if (references.references > 0 || slug === 'facilities') {
      if (wantsHtml) return context.redirect(`/wiki/edit/${encodeURIComponent(slug)}?error=referenced`, 303);
      return errorResponse(409, 'conflict', '设施表仍引用这个 Wiki 页面，不能删除。');
    }
    const result = await deleteWikiPage(slug, version);
    if (result.status === 'not_found') return errorResponse(404, 'not_found', 'Wiki 页面不存在。');
    if (result.status === 'conflict') {
      if (wantsHtml) return context.redirect(`/wiki/edit/${encodeURIComponent(slug)}?error=conflict`, 303);
      return errorResponse(409, 'conflict', '删除冲突：页面已被更新，请刷新后再试。', {
        currentVersion: String(result.currentVersion ?? version),
      });
    }
    if (wantsHtml) return context.redirect('/wiki/edit?deleted=1', 303);
    return json({ ok: true, slug });
  } catch (error) {
    console.error('Wiki page delete failed', error);
    return errorResponse(500, 'server_error', 'Wiki 页面删除失败。');
  }
}

export const PATCH: APIRoute = async (context) => {
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的页面参数。');
  return handleUpdate(context, payload, false);
};

export const DELETE: APIRoute = async (context) => {
  const token = context.request.headers.get('x-csrf-token') ?? '';
  const version = versionFrom(context.url.searchParams.get('version'));
  return handleDelete(context, token, version, false);
};

// Native HTML form fallback. JS requests use PATCH/DELETE and receive JSON.
export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的页面参数。');
  if (payload.data.intent === 'delete') {
    return handleDelete(context, payload.token, versionFrom(payload.data.version), wantsHtml);
  }
  return handleUpdate(context, payload, wantsHtml);
};
