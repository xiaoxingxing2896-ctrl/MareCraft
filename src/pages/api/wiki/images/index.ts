import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { errorResponse, isHtmlRequest, json } from '../../../../lib/http';
import { inspectImage, sha256Hex } from '../../../../lib/image';
import { requireWikiWriteAccess, deleteWikiImageObject } from '../../../../lib/wiki-api';
import { isValidWikiSlug, MAX_WIKI_IMAGE_BYTES } from '../../../../lib/wiki-validation';

function cleanFilename(value: string): string {
  const base = value.replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop() ?? '';
  return base.trim().slice(0, 200);
}

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return errorResponse(400, 'invalid_input', '请提交有效的图片表单。');
  }
  const formToken = form.get('csrfToken');
  const token =
    context.request.headers.get('x-csrf-token') ||
    (typeof formToken === 'string' ? formToken : '');
  const denied = requireWikiWriteAccess(context, token);
  if (denied) return denied;
  const returnSlugValue = form.get('returnSlug');
  const returnSlug =
    typeof returnSlugValue === 'string' && isValidWikiSlug(returnSlugValue) ? returnSlugValue : '';
  const errorBack = (code: string) =>
    context.redirect(
      returnSlug ? `/wiki/edit/${encodeURIComponent(returnSlug)}?error=${code}` : `/wiki/edit?error=${code}`,
      303,
    );

  const value = form.get('image');
  if (!(value instanceof File) || (value.size === 0 && value.name === '')) {
    return wantsHtml ? errorBack('image-required') : errorResponse(422, 'invalid_input', '请选择一张图片。');
  }
  if (value.size === 0) {
    return wantsHtml ? errorBack('image-empty') : errorResponse(422, 'invalid_input', '图片不能是空文件。');
  }
  if (value.size > MAX_WIKI_IMAGE_BYTES) {
    return wantsHtml
      ? errorBack('image-size')
      : errorResponse(413, 'payload_too_large', 'Wiki 配图不能超过 4 MB。');
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await value.arrayBuffer());
  } catch {
    return wantsHtml ? errorBack('image-read') : errorResponse(422, 'invalid_input', '无法读取上传的图片。');
  }
  const info = inspectImage(bytes);
  if (!info) {
    return wantsHtml
      ? errorBack('image-type')
      : errorResponse(415, 'unsupported_media_type', '只接受真实的 PNG、JPEG、WebP 或 GIF 图片。');
  }

  const id = crypto.randomUUID();
  const objectKey = `wiki/${id}.${info.extension}`;
  const etag = await sha256Hex(bytes);
  const filename = cleanFilename(value.name) || `wiki-image.${info.extension}`;
  const now = new Date().toISOString();
  try {
    await runtimeEnv.MEDIA.put(objectKey, bytes, {
      httpMetadata: { contentType: info.contentType },
      customMetadata: { source: 'wiki-image', imageId: id },
    });
    try {
      await runtimeEnv.DB.prepare(
        `INSERT INTO wiki_images
           (id, object_key, filename, content_type, width, height, byte_size, etag, uploaded_by, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
        .bind(
          id,
          objectKey,
          filename,
          info.contentType,
          info.width,
          info.height,
          value.size,
          etag,
          context.locals.user.id,
          now,
        )
        .run();
    } catch (error) {
      await deleteWikiImageObject(objectKey);
      throw error;
    }
    if (wantsHtml) {
      return context.redirect(
        returnSlug
          ? `/wiki/edit/${encodeURIComponent(returnSlug)}?image=uploaded`
          : '/wiki/edit?image=uploaded',
        303,
      );
    }
    return json(
      {
        image: {
          id,
          url: `/media/wiki/${id}`,
          filename,
          contentType: info.contentType,
          width: info.width,
          height: info.height,
          byteSize: value.size,
          etag,
        },
      },
      201,
    );
  } catch (error) {
    console.error('Wiki image upload failed', error);
    if (wantsHtml) return errorBack('image-save');
    return errorResponse(500, 'server_error', '图片上传失败，请稍后重试。');
  }
};
