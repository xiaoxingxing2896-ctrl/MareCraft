import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../../../lib/http';
import {
  csrfTokenFromForm,
  deletePhotoObjectsWithRetry,
  readPostForm,
  requirePostWriteAccess,
} from '../../../../../lib/post-api';
import { canManagePost, countPostPhotos, findPhoto, findPost } from '../../../../../lib/posts';

async function removePhoto(context: APIContext, token: string, wantsHtml: boolean): Promise<Response> {
  const postId = context.params.id;
  const photoId = context.params.photoId;
  if (!postId || !photoId) return errorResponse(404, 'not_found', '图片不存在。');
  const denied = requirePostWriteAccess(context, token);
  if (denied) return denied;
  try {
    const post = await findPost(postId);
    if (!post) return errorResponse(404, 'not_found', '建设记录不存在。');
    if (!canManagePost(post, context.locals.user)) {
      return errorResponse(403, 'forbidden', '你没有权限删除这条建设记录的图片。');
    }
    const photo = await findPhoto(photoId);
    if (!photo || photo.post_id !== postId) {
      return errorResponse(404, 'not_found', '图片不存在。');
    }
    const cleanup = await deletePhotoObjectsWithRetry([photo.object_key]);
    if (cleanup.failed.length > 0) {
      console.error('Photo delete R2 cleanup failed', { postId, photoId });
      return errorResponse(500, 'server_error', '图片清理失败，已保留记录以便重试。');
    }
    await runtimeEnv.DB.prepare('DELETE FROM post_photos WHERE id = ?').bind(photoId).run();
    if (wantsHtml) {
      return context.redirect(`/history/${encodeURIComponent(postId)}/edit?photo=deleted`, 303);
    }
    return json({ ok: true, postId, photoId, remainingPhotos: await countPostPhotos(postId) });
  } catch (error) {
    console.error('Photo delete failed', error);
    return errorResponse(500, 'server_error', '图片删除失败，请稍后重试。');
  }
}

export const DELETE: APIRoute = async (context) => {
  const token = context.request.headers.get('x-csrf-token') ?? '';
  return removePhoto(context, token, false);
};

// Native form fallback; JS requests use DELETE.
export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const form = await readPostForm(context.request);
  if (!form) return errorResponse(400, 'invalid_input', '请提交表单数据。');
  return removePhoto(context, csrfTokenFromForm(context.request, form), wantsHtml);
};
