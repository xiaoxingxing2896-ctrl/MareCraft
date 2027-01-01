import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../../lib/http';
import {
  deleteWikiImageObject,
  readWikiPayload,
  requireWikiWriteAccess,
} from '../../../../lib/wiki-api';
import {
  findWikiImage,
  isWikiImageReferenced,
} from '../../../../lib/wiki-store';
import { isValidWikiSlug } from '../../../../lib/wiki-validation';

async function removeImage(
  context: APIContext,
  token: string,
  wantsHtml: boolean,
  returnSlug = '',
): Promise<Response> {
  const id = context.params.id;
  if (!id) return errorResponse(404, 'not_found', '图片不存在。');
  const denied = requireWikiWriteAccess(context, token);
  if (denied) return denied;
  try {
    const image = await findWikiImage(id);
    if (!image) return errorResponse(404, 'not_found', '图片不存在。');
    if (await isWikiImageReferenced(id)) {
      if (wantsHtml) {
        return context.redirect(
          returnSlug
            ? `/wiki/edit/${encodeURIComponent(returnSlug)}?error=image-referenced`
            : '/wiki/edit?error=image-referenced',
          303,
        );
      }
      return errorResponse(409, 'conflict', '这个图片仍被 Wiki 页面引用，暂不能删除。');
    }
    const removed = await deleteWikiImageObject(image.object_key);
    if (!removed) {
      return errorResponse(500, 'server_error', '图片清理失败，已保留记录以便重试。');
    }
    await runtimeEnv.DB.prepare('DELETE FROM wiki_images WHERE id = ?').bind(id).run();
    if (wantsHtml) {
      return context.redirect(
        returnSlug
          ? `/wiki/edit/${encodeURIComponent(returnSlug)}?image=deleted`
          : '/wiki/edit?image=deleted',
        303,
      );
    }
    return json({ ok: true, id });
  } catch (error) {
    console.error('Wiki image delete failed', error);
    return errorResponse(500, 'server_error', '图片删除失败。');
  }
}

export const DELETE: APIRoute = async (context) => {
  const token = context.request.headers.get('x-csrf-token') ?? '';
  return removeImage(context, token, false);
};

// Native HTML form fallback.
export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的表单。');
  const returnSlugValue = payload.data.returnSlug;
  const returnSlug =
    typeof returnSlugValue === 'string' && isValidWikiSlug(returnSlugValue) ? returnSlugValue : '';
  return removeImage(context, payload.token, wantsHtml, returnSlug);
};
