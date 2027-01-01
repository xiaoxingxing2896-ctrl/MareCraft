import type { APIContext } from 'astro';
import { validateCsrf } from './auth/guards';
import { runtimeEnv } from './env';
import { errorResponse } from './http';
import { inspectImage, sha256Hex, type ImageInfo } from './image';
import { MAX_PHOTOS_PER_POST, MAX_PHOTO_BYTES } from './post-validation';

export interface PreparedPhoto {
  id: string;
  objectKey: string;
  bytes: Uint8Array;
  info: ImageInfo;
  hash: string;
  byteSize: number;
}

export function requirePostWriteAccess(context: APIContext, token: string): Response | null {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!validateCsrf(context, token)) {
    return errorResponse(403, 'csrf', '操作已过期，请刷新页面后再试。');
  }
  return null;
}

export async function readPostForm(request: Request): Promise<FormData | null> {
  const contentType = request.headers.get('content-type') ?? '';
  if (
    !contentType.includes('multipart/form-data') &&
    !contentType.includes('application/x-www-form-urlencoded')
  ) {
    return null;
  }
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

export function csrfTokenFromForm(request: Request, form: FormData): string {
  const header = request.headers.get('x-csrf-token');
  if (header) return header;
  const value = form.get('csrfToken');
  return typeof value === 'string' ? value : '';
}

export function collectPhotoFiles(form: FormData): File[] {
  return form
    .getAll('photos')
    .filter(
      (entry): entry is File =>
        entry instanceof File && !(entry.size === 0 && entry.name === ''),
    );
}

export async function preparePhotos(
  files: File[],
  existingCount: number,
  postId: string,
): Promise<{
  photos?: PreparedPhoto[];
  error?: string;
  status?: 413 | 415 | 422;
  code?: 'payload_too_large' | 'unsupported_media_type' | 'invalid_input';
}> {
  if (existingCount + files.length > MAX_PHOTOS_PER_POST) {
    return { error: `每篇帖子最多 ${MAX_PHOTOS_PER_POST} 张图片。` };
  }
  const photos: PreparedPhoto[] = [];
  for (const file of files) {
    if (file.size === 0) return { error: '图片不能是空文件。' };
    if (file.size > MAX_PHOTO_BYTES) {
      return {
        error: `每张图片不能超过 ${MAX_PHOTO_BYTES / 1024 / 1024} MB。`,
        status: 413,
        code: 'payload_too_large',
      };
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return { error: '无法读取上传的图片。' };
    }
    const info = inspectImage(bytes);
    if (!info || info.contentType === 'image/gif') {
      return {
        error: '只接受真实的 PNG、JPEG 或 WebP 图片，扩展名或 MIME 不能替代内容校验。',
        status: 415,
        code: 'unsupported_media_type',
      };
    }
    const id = crypto.randomUUID();
    photos.push({
      id,
      objectKey: `posts/${postId}/${id}.${info.extension}`,
      bytes,
      info,
      hash: await sha256Hex(bytes),
      byteSize: file.size,
    });
  }
  return { photos };
}

export async function uploadPreparedPhotos(photos: PreparedPhoto[]): Promise<PreparedPhoto[]> {
  const uploaded: PreparedPhoto[] = [];
  try {
    for (const photo of photos) {
      await runtimeEnv.MEDIA.put(photo.objectKey, photo.bytes, {
        httpMetadata: { contentType: photo.info.contentType },
        customMetadata: { source: 'post-photo', photoId: photo.id },
      });
      uploaded.push(photo);
    }
    return uploaded;
  } catch (error) {
    await deletePhotoObjectsWithRetry(uploaded.map((photo) => photo.objectKey));
    throw error;
  }
}

export async function deletePhotoObjectsWithRetry(
  keys: string[],
  attempts = 2,
): Promise<{ deleted: string[]; failed: string[] }> {
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const key of keys) {
    let removed = false;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        await runtimeEnv.MEDIA.delete(key);
        removed = true;
        break;
      } catch (error) {
        console.error('Post photo R2 delete failed', { key, attempt: attempt + 1, error });
      }
    }
    if (removed) deleted.push(key);
    else failed.push(key);
  }
  return { deleted, failed };
}

export function photoInsertStatement(
  db: D1Database,
  postId: string,
  photo: PreparedPhoto,
  sortOrder: number,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO post_photos
         (id, post_id, object_key, content_type, width, height, byte_size, photo_hash, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      photo.id,
      postId,
      photo.objectKey,
      photo.info.contentType,
      photo.info.width,
      photo.info.height,
      photo.byteSize,
      photo.hash,
      sortOrder,
      now,
    );
}
