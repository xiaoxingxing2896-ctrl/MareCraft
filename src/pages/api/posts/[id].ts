import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../lib/http';
import {
  csrfTokenFromForm,
  deletePhotoObjectsWithRetry,
  readPostForm,
  requirePostWriteAccess,
} from '../../../lib/post-api';
import { validatePostText } from '../../../lib/post-validation';
import {
  canManagePost,
  getPostDetail,
  serializePhoto,
  serializePost,
} from '../../../lib/posts';

export const GET: APIRoute = async ({ params }) => {
  const id = params.id;
  if (!id) return errorResponse(404, 'not_found', '建设记录不存在。');
  try {
    const detail = await getPostDetail(id);
    if (!detail) return errorResponse(404, 'not_found', '建设记录不存在。');
    return json({
      post: serializePost(detail.post),
      photos: detail.photos.map(serializePhoto),
    });
  } catch (error) {
    console.error('Post read failed', error);
    return errorResponse(500, 'server_error', '建设记录暂时不可用。');
  }
};

async function updatePost(context: APIContext, wantsHtml: boolean): Promise<Response> {
  const id = context.params.id;
  if (!id) return errorResponse(404, 'not_found', '建设记录不存在。');
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  const form = await readPostForm(context.request);
  if (!form) return errorResponse(400, 'invalid_input', '请提交表单数据。');
  const denied = requirePostWriteAccess(context, csrfTokenFromForm(context.request, form));
  if (denied) return denied;

  const current = await getPostDetail(id);
  if (!current) return errorResponse(404, 'not_found', '建设记录不存在。');
  if (!canManagePost(current.post, context.locals.user)) {
    return errorResponse(403, 'forbidden', '你没有权限编辑这条建设记录。');
  }

  const titleValue = form.get('title');
  const bodyValue = form.get('body');
  const validation = validatePostText(
    {
      title: typeof titleValue === 'string' ? titleValue : undefined,
      body: typeof bodyValue === 'string' ? bodyValue : undefined,
    },
    { title: current.post.title, body: current.post.body },
  );
  if (!validation.value) {
    return errorResponse(422, 'invalid_input', '请检查帖子内容。', validation.errors);
  }
  const now = new Date().toISOString();
  try {
    await runtimeEnv.DB.prepare(
      `UPDATE posts SET title = ?, body = ?, version = version + 1, updated_at = ? WHERE id = ?`,
    )
      .bind(validation.value.title, validation.value.body, now, id)
      .run();
    if (wantsHtml) return context.redirect(`/history/${encodeURIComponent(id)}?saved=1`, 303);
    const updated = await getPostDetail(id);
    if (!updated) return errorResponse(404, 'not_found', '建设记录不存在。');
    return json({
      post: serializePost(updated.post),
      photos: updated.photos.map(serializePhoto),
    });
  } catch (error) {
    console.error('Post update failed', error);
    return errorResponse(500, 'server_error', '建设记录保存失败。');
  }
}

async function deletePost(
  context: APIContext,
  token: string,
  wantsHtml: boolean,
): Promise<Response> {
  const id = context.params.id;
  if (!id) return errorResponse(404, 'not_found', '建设记录不存在。');
  const denied = requirePostWriteAccess(context, token);
  if (denied) return denied;

  try {
    const detail = await getPostDetail(id);
    if (!detail) return errorResponse(404, 'not_found', '建设记录不存在。');
    if (!canManagePost(detail.post, context.locals.user)) {
      return errorResponse(403, 'forbidden', '你没有权限删除这条建设记录。');
    }

    const cleanup = await deletePhotoObjectsWithRetry(
      detail.photos.map((photo) => photo.object_key),
    );
    if (cleanup.failed.length > 0) {
      const deletedKeys = new Set(cleanup.deleted);
      const removedRows = detail.photos.filter((photo) => deletedKeys.has(photo.object_key));
      if (removedRows.length > 0) {
        await runtimeEnv.DB.batch(
          removedRows.map((photo) =>
            runtimeEnv.DB.prepare('DELETE FROM post_photos WHERE id = ?').bind(photo.id),
          ),
        );
      }
      console.error('Post delete photo cleanup failed', { postId: id, failed: cleanup.failed });
      return errorResponse(
        500,
        'server_error',
        '部分图片清理失败，记录已保留以便重试删除。',
      );
    }

    const db = runtimeEnv.DB;
    await db.batch([
      db.prepare('DELETE FROM post_photos WHERE post_id = ?').bind(id),
      db.prepare('DELETE FROM posts WHERE id = ?').bind(id),
    ]);
    if (wantsHtml) return context.redirect('/history', 303);
    return json({ ok: true, id });
  } catch (error) {
    console.error('Post delete failed', error);
    return errorResponse(500, 'server_error', '建设记录删除失败，请稍后重试。');
  }
}

export const PATCH: APIRoute = async (context) => updatePost(context, false);

export const DELETE: APIRoute = async (context) => {
  const token = context.request.headers.get('x-csrf-token') ?? '';
  return deletePost(context, token, false);
};

// Native HTML forms can only POST. JS requests use PATCH/DELETE above.
export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const form = await readPostForm(context.request);
  if (!form) return errorResponse(400, 'invalid_input', '请提交表单数据。');
  const intent = typeof form.get('intent') === 'string' ? form.get('intent') : 'update';
  if (intent === 'delete') {
    const denied = requirePostWriteAccess(context, csrfTokenFromForm(context.request, form));
    if (denied) return denied;
    return deletePost(context, csrfTokenFromForm(context.request, form), wantsHtml);
  }
  // updatePost parses the form again; Astro exposes a fresh Request in each
  // API invocation, but the body has already been consumed here, so handle
  // the update inline by reusing this parsed form.
  return updatePostFromForm(context, form, wantsHtml);
};

async function updatePostFromForm(
  context: APIContext,
  form: FormData,
  wantsHtml: boolean,
): Promise<Response> {
  const id = context.params.id;
  if (!id) return errorResponse(404, 'not_found', '建设记录不存在。');
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  const denied = requirePostWriteAccess(context, csrfTokenFromForm(context.request, form));
  if (denied) return denied;
  const current = await getPostDetail(id);
  if (!current) return errorResponse(404, 'not_found', '建设记录不存在。');
  if (!canManagePost(current.post, context.locals.user)) {
    return errorResponse(403, 'forbidden', '你没有权限编辑这条建设记录。');
  }
  const titleValue = form.get('title');
  const bodyValue = form.get('body');
  const validation = validatePostText(
    {
      title: typeof titleValue === 'string' ? titleValue : undefined,
      body: typeof bodyValue === 'string' ? bodyValue : undefined,
    },
    { title: current.post.title, body: current.post.body },
  );
  if (!validation.value) {
    return errorResponse(422, 'invalid_input', '请检查帖子内容。', validation.errors);
  }
  try {
    await runtimeEnv.DB.prepare(
      `UPDATE posts SET title = ?, body = ?, version = version + 1, updated_at = ? WHERE id = ?`,
    )
      .bind(validation.value.title, validation.value.body, new Date().toISOString(), id)
      .run();
    if (wantsHtml) return context.redirect(`/history/${encodeURIComponent(id)}?saved=1`, 303);
    const updated = await getPostDetail(id);
    if (!updated) return errorResponse(404, 'not_found', '建设记录不存在。');
    return json({
      post: serializePost(updated.post),
      photos: updated.photos.map(serializePhoto),
    });
  } catch (error) {
    console.error('Post update failed', error);
    return errorResponse(500, 'server_error', '建设记录保存失败。');
  }
}

