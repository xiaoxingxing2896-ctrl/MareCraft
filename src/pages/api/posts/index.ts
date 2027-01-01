import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../lib/http';
import {
  collectPhotoFiles,
  csrfTokenFromForm,
  deletePhotoObjectsWithRetry,
  photoInsertStatement,
  preparePhotos,
  readPostForm,
  requirePostWriteAccess,
  uploadPreparedPhotos,
} from '../../../lib/post-api';
import { POST_PAGE_SIZE, parsePage, validatePostText } from '../../../lib/post-validation';
import { getPostDetail, listPosts, serializePhoto, serializePost, serializePostList } from '../../../lib/posts';

export const GET: APIRoute = async ({ url }) => {
  const page = parsePage(url.searchParams.get('page'));
  try {
    const result = await listPosts(page, POST_PAGE_SIZE);
    return json({
      posts: result.posts.map(serializePostList),
      page: result.page,
      pageSize: POST_PAGE_SIZE,
      total: result.total,
      totalPages: result.totalPages,
    });
  } catch (error) {
    console.error('Post list failed', error);
    return errorResponse(500, 'server_error', '建设记录暂时不可用。');
  }
};

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }

  const form = await readPostForm(context.request);
  if (!form) return errorResponse(400, 'invalid_input', '请提交表单数据。');
  const denied = requirePostWriteAccess(context, csrfTokenFromForm(context.request, form));
  if (denied) return denied;

  const titleValue = form.get('title');
  const bodyValue = form.get('body');
  const validation = validatePostText({
    title: typeof titleValue === 'string' ? titleValue : undefined,
    body: typeof bodyValue === 'string' ? bodyValue : undefined,
  });
  if (!validation.value) {
    return errorResponse(422, 'invalid_input', '请检查帖子内容。', validation.errors);
  }

  const postId = crypto.randomUUID();
  const now = new Date().toISOString();
  const files = collectPhotoFiles(form);
  if (files.length > 1) {
    return errorResponse(422, 'invalid_input', '图片不符合要求。', {
      photos: '每次请求只能上传一张图片。',
    });
  }
  const prepared = await preparePhotos(files, 0, postId);
  if (!prepared.photos) {
    return errorResponse(prepared.status ?? 422, prepared.code ?? 'invalid_input', '图片不符合要求。', {
      photos: prepared.error ?? '图片校验失败。',
    });
  }

  let uploaded: Awaited<ReturnType<typeof uploadPreparedPhotos>> = [];
  try {
    uploaded = await uploadPreparedPhotos(prepared.photos);
    const db = runtimeEnv.DB;
    const statements = [
      db
        .prepare(
          `INSERT INTO posts (id, title, body, author_id, version, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, 0, ?, ?)`,
        )
        .bind(postId, validation.value.title, validation.value.body, context.locals.user.id, now, now),
      ...uploaded.map((photo, index) => photoInsertStatement(db, postId, photo, index, now)),
    ];
    await db.batch(statements);

    const detail = await getPostDetail(postId);
    if (!detail) return errorResponse(500, 'server_error', '帖子已创建但无法读取。');
    if (wantsHtml) return context.redirect(`/history/${encodeURIComponent(postId)}`, 303);
    return json(
      {
        post: serializePost(detail.post),
        photos: detail.photos.map(serializePhoto),
        photoCount: detail.photos.length,
      },
      201,
    );
  } catch (error) {
    console.error('Post create failed', error);
    if (uploaded.length > 0) {
      const cleanup = await deletePhotoObjectsWithRetry(uploaded.map((photo) => photo.objectKey));
      if (cleanup.failed.length > 0) console.error('Post create cleanup failed', cleanup.failed);
    }
    return errorResponse(500, 'server_error', '帖子发布失败，请稍后重试。');
  }
};
