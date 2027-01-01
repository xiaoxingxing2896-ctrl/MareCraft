import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { hasRole, validateCsrf } from '../../../../lib/auth/guards';
import {
  errorMessage,
  errorResponse,
  isHtmlRequest,
  json,
} from '../../../../lib/http';
import { sha256Hex } from '../../../../lib/image';
import { isWorld } from '../../../../lib/map-schema';
import {
  deleteTileObject,
  findTileAt,
  listAdminTiles,
  listAllAdminTiles,
  serializeAdminTile,
} from '../../../../lib/tile-admin';
import {
  MAX_TILE_BYTES,
  validateTileUpload,
  type TileUploadResult,
} from '../../../../lib/tile-validation';

function uploadErrorCode(result: Extract<TileUploadResult, { ok: false }>): string {
  return result.code;
}

export const GET: APIRoute = async (context) => {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(context.locals.user.role, ['admin', 'owner'])) {
    return errorResponse(403, 'forbidden', '只有管理员与所有者可以查看瓦片列表。');
  }
  const worldParam = context.url.searchParams.get('world');
  const search = context.url.searchParams.get('q') ?? '';
  if (worldParam !== null && !isWorld(worldParam)) {
    return errorResponse(400, 'invalid_input', '未知的地图维度。');
  }
  try {
    const rows = worldParam
      ? await listAdminTiles(worldParam, search)
      : await listAllAdminTiles(search);
    const layer = context.url.searchParams.get('layer');
    const filtered =
      layer === 'base' || layer === 'overlay'
        ? rows.filter((row) => row.layer === layer)
        : rows;
    return json({
      world: worldParam,
      tiles: filtered.map(serializeAdminTile),
    });
  } catch (error) {
    console.error('Admin tile list failed', error);
    return errorResponse(500, 'server_error', '瓦片列表暂时不可用。');
  }
};

async function uploadTile(context: APIContext): Promise<Response> {
  const actor = context.locals.user;
  const session = context.locals.session;
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const worldParam = context.url.searchParams.get('world') ?? '';
  const redirectWorld = isWorld(worldParam) ? worldParam : 'overworld';
  const back = (error: string) =>
    context.redirect(`/admin/tiles?world=${redirectWorld}&error=${error}`, 303);
  if (!actor || !session) {
    return html
      ? context.redirect('/account/login?redirect=/admin/tiles', 303)
      : errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(actor.role, ['admin', 'owner'])) {
    return html ? back('forbidden') : errorResponse(403, 'forbidden', '只有管理员与所有者可以上传瓦片。');
  }
  if (!contentType.includes('multipart/form-data')) {
    return html ? back('invalid_input') : errorResponse(400, 'invalid_input', '请使用 multipart/form-data 上传瓦片。');
  }
  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return html ? back('invalid_input') : errorResponse(400, 'invalid_input', '请提交有效的瓦片上传表单。');
  }
  const formToken = form.get('csrfToken');
  const token =
    context.request.headers.get('x-csrf-token') ||
    (typeof formToken === 'string' ? formToken : '');
  if (!validateCsrf(context, token)) {
    return html ? back('csrf') : errorResponse(403, 'csrf', errorMessage('csrf'));
  }
  const worldValue = form.get('world');
  const layerValue = form.get('layer');
  if (!isWorld(typeof worldValue === 'string' ? worldValue : null)) {
    return html ? back('invalid_world') : errorResponse(422, 'invalid_input', '请选择有效的地图维度。');
  }
  const world = typeof worldValue === 'string' ? (worldValue as 'overworld' | 'nether' | 'end') : 'overworld';
  if (layerValue !== 'base' && layerValue !== 'overlay') {
    return html ? back('invalid_layer') : errorResponse(422, 'invalid_input', '请选择基础层或覆盖层。');
  }
  const layer = layerValue;
  const value = form.get('tile') ?? form.get('image');
  if (!(value instanceof File) || (value.size === 0 && value.name === '')) {
    return html ? back('required') : errorResponse(422, 'invalid_input', '请选择一张 1024×1024 PNG 瓦片。');
  }
  if (value.size > MAX_TILE_BYTES) {
    return html
      ? back('size')
      : errorResponse(413, 'payload_too_large', '瓦片文件不能超过 8 MB。');
  }
  const bytes = new Uint8Array(await value.arrayBuffer());
  const validation = validateTileUpload(value.name, bytes);
  if (!validation.ok) {
    const code = uploadErrorCode(validation);
    const status = code === 'size' ? 413 : code === 'type' ? 415 : 422;
    const errorCode = code === 'size' ? 'payload_too_large' : code === 'type' ? 'unsupported_media_type' : 'invalid_input';
    return html ? back(code) : errorResponse(status, errorCode, validation.message);
  }

  const xValue = form.get('x');
  const zValue = form.get('z');
  const hasX = typeof xValue === 'string' && xValue.trim() !== '';
  const hasZ = typeof zValue === 'string' && zValue.trim() !== '';
  if (hasX !== hasZ) {
    return html ? back('coordinates') : errorResponse(422, 'invalid_input', 'X/Z 坐标必须同时提供，并与文件名一致。');
  }
  if (hasX && hasZ) {
    const xText = (xValue as string).trim();
    const zText = (zValue as string).trim();
    const x = /^-?\d+$/.test(xText) ? Number(xText) : Number.NaN;
    const z = /^-?\d+$/.test(zText) ? Number(zText) : Number.NaN;
    if (x !== validation.x || z !== validation.z) {
      return html ? back('coordinates') : errorResponse(422, 'invalid_input', '表单坐标必须与文件名中的 X/Z 一致。');
    }
  }

  const expectedEtagValue = form.get('expectedEtag');
  const expectedEtag = typeof expectedEtagValue === 'string' ? expectedEtagValue.trim() : '';
  const db = runtimeEnv.DB;
  try {
    const existing = await findTileAt(world, layer, validation.x, validation.z);
    if (existing) {
      if (!expectedEtag) {
        return html
          ? back('conflict_missing_etag')
          : errorResponse(409, 'conflict', '该坐标已有瓦片；替换必须携带当前 ETag，请刷新页面后重试。');
      }
      if (expectedEtag !== existing.etag) {
        return html
          ? back('conflict_stale')
          : errorResponse(409, 'conflict', '瓦片已被其他上传更新，请刷新页面后重试。');
      }
    }

    // Every upload gets its own R2 key and revision token. A content-only ETag
    // has an ABA problem: re-uploading identical bytes would keep the same
    // ETag and let another concurrent replacement pass its guard.
    const uploadId = crypto.randomUUID();
    const id = existing?.id ?? uploadId;
    const objectKey = `tiles/uploads/${world}/${layer}/x${validation.x}_z${validation.z}-${uploadId}.png`;
    const contentHash = await sha256Hex(bytes);
    const etag = await sha256Hex(new TextEncoder().encode(`${uploadId}:${contentHash}`));
    const now = new Date().toISOString();
    try {
      await runtimeEnv.MEDIA.put(objectKey, bytes, {
        httpMetadata: { contentType: 'image/png' },
        customMetadata: {
          source: 'tile-upload',
          tileId: id,
          world,
          layer,
          x: String(validation.x),
          z: String(validation.z),
        },
      });
    } catch (error) {
      console.error('Tile R2 put failed', error);
      return html ? back('storage') : errorResponse(500, 'server_error', '瓦片写入存储失败，请稍后重试。');
    }

    let result: 'created' | 'replaced' = 'created';
    try {
      if (existing) {
        const updated = await db
          .prepare(
            `UPDATE tiles
             SET object_key = ?, etag = ?, width = ?, height = ?, uploaded_by = ?,
                 is_demo = 0, updated_at = ?
             WHERE id = ? AND etag = ?`,
          )
          .bind(
            objectKey,
            etag,
            validation.width,
            validation.height,
            actor.id,
            now,
            existing.id,
            expectedEtag,
          )
          .run();
        if ((updated.meta?.changes ?? 0) !== 1) {
          await deleteTileObject(objectKey);
          return html
            ? back('conflict_stale')
            : errorResponse(409, 'conflict', '瓦片已被其他上传更新，请刷新页面后重试。');
        }
        result = 'replaced';
      } else {
        try {
          await db
            .prepare(
              `INSERT INTO tiles
                 (id, world, layer, x, z, object_key, etag, width, height, uploaded_by, is_demo, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
            )
            .bind(
              id,
              world,
              layer,
              validation.x,
              validation.z,
              objectKey,
              etag,
              validation.width,
              validation.height,
              actor.id,
              now,
              now,
            )
            .run();
        } catch (error) {
          await deleteTileObject(objectKey);
          const message = error instanceof Error ? error.message : '';
          if (message.includes('UNIQUE')) {
            return html
              ? back('conflict_created')
              : errorResponse(409, 'conflict', '该坐标已被其他上传创建，请刷新页面后重试。');
          }
          throw error;
        }
      }
    } catch (error) {
      if (error instanceof Response) throw error;
      if (!existing) throw error;
      await deleteTileObject(objectKey);
      throw error;
    }

    let cleanupFailed = false;
    if (existing && existing.object_key !== objectKey) {
      cleanupFailed = !(await deleteTileObject(existing.object_key));
    }
    if (html) {
      return context.redirect(
        `/admin/tiles?world=${world}&result=${result}${cleanupFailed ? '&cleanup=failed' : ''}`,
        303,
      );
    }
    const row = await findTileAt(world, layer, validation.x, validation.z);
    return json(
      {
        result,
        tile: row ? serializeAdminTile(row) : { id, world, layer, x: validation.x, z: validation.z, etag },
        ...(cleanupFailed ? { cleanupWarning: '旧瓦片 R2 对象清理失败，已记录日志。' } : {}),
      },
      result === 'created' ? 201 : 200,
    );
  } catch (error) {
    console.error('Tile upload failed', error);
    return html ? back('server_error') : errorResponse(500, 'server_error', '瓦片上传失败，请稍后重试。');
  }
}

export const POST: APIRoute = (context) => uploadTile(context);
