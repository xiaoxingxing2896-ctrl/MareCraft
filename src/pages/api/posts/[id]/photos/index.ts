import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../../../lib/http';
import {
  collectPhotoFiles,
  csrfTokenFromForm,
  deletePhotoObjectsWithRetry,
  photoInsertStatement,
  preparePhotos,
  readPostForm,
  requirePostWriteAccess,
  uploadPreparedPhotos,
} from '../../../../../lib/post-api';
import {
  canManagePost,
  getPostDetail,
  nextPhotoSortOrder,
  serializePost,
} from '../../../../../lib/posts';

export const POST: APIRoute = async (context) => {
  const postId = context.params.id;
  if (!postId) return errorResponse(404, 'not_found', '建设记录不存在。');
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const form = await readPostForm(context.request);
  if (!form) return errorResponse(400, 'invalid_input', '请提交表单数据。');
  const denied = requirePostWriteAccess(context, csrfTokenFromForm(context.request, form));
  if (denied) return denied;

  try {
    const detail = await getPostDetail(postId);
    if (!detail) return errorResponse(404, 'not_found', '建设记录不存在。');
    if (!canManagePost(detail.post, context.locals.user)) {
      return errorResponse(403, 'forbidden', '你没有权限修改这条建设记录的图片。');
    }
    const files = collectPhotoFiles(form);
    if (files.length !== 1) {
      return errorResponse(422, 'invalid_input', '图片不符合要求。', {
        photos: files.length === 0 ? '请选择一张图片。' : '每次请求只能上传一张图片。',
      });
    }
    const prepared = await preparePhotos(files, detail.photos.length, postId);
    if (!prepared.photos) {
      return errorResponse(prepared.status ?? 422, prepared.code ?? 'invalid_input', '图片不符合要求。', {
        photos: prepared.error ?? '图片校验失败。',
      });
    }

    let uploaded: Awaited<ReturnType<typeof uploadPreparedPhotos>> = [];
    try {
      uploaded = await uploadPreparedPhotos(prepared.photos);
      const now = new Date().toISOString();
      const startOrder = await nextPhotoSortOrder(postId);
      await runtimeEnv.DB.batch(
        uploaded.map((photo, index) =>
          photoInsertStatement(runtimeEnv.DB, postId, photo, startOrder + index, now),
        ),
      );
      if (wantsHtml) {
        return context.redirect(`/history/${encodeURIComponent(postId)}/edit?photos=added`, 303);
      }
      const updated = await getPostDetail(postId);
      if (!updated) return errorResponse(500, 'server_error', '图片已保存但记录无法读取。');
      return json(
        {
          photos: uploaded.map((photo) => ({
            id: photo.id,
            url: `/media/posts/${photo.id}?v=${photo.hash.slice(0, 16)}`,
            contentType: photo.info.contentType,
            width: photo.info.width,
            height: photo.info.height,
            byteSize: photo.byteSize,
          })),
          post: serializePost(updated.post),
          photoCount: updated.photos.length,
        },
        201,
      );
    } catch (error) {
      console.error('Post photo append failed', error);
      if (uploaded.length > 0) {
        const cleanup = await deletePhotoObjectsWithRetry(uploaded.map((photo) => photo.objectKey));
        if (cleanup.failed.length > 0) console.error('Post photo append cleanup failed', cleanup.failed);
      }
      return errorResponse(500, 'server_error', '图片上传失败，请稍后重试。');
    }
  } catch (error) {
    console.error('Post photo append read failed', error);
    return errorResponse(500, 'server_error', '图片上传失败，请稍后重试。');
  }
};
