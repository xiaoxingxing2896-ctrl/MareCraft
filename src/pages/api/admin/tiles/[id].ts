import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { csrfTokenFromRequest, hasRole, validateCsrf } from '../../../../lib/auth/guards';
import {
  errorMessage,
  errorResponse,
  isHtmlRequest,
  json,
  readFields,
  stringField,
} from '../../../../lib/http';
import {
  deleteTileObject,
  findAdminTile,
  findTileAt,
} from '../../../../lib/tile-admin';

async function removeTile(context: APIContext): Promise<Response> {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const actor = context.locals.user;
  const session = context.locals.session;
  const id = context.params.id;
  if (!actor || !session) {
    return html
      ? context.redirect('/account/login?redirect=/admin/tiles', 303)
      : errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(actor.role, ['admin', 'owner'])) {
    return html
      ? context.redirect('/admin/tiles?error=forbidden', 303)
      : errorResponse(403, 'forbidden', '只有管理员与所有者可以删除瓦片。');
  }
  if (!id) return html ? context.redirect('/admin/tiles?error=not_found', 303) : errorResponse(404, 'not_found', '瓦片不存在。');

  let fields: Record<string, string | File> = {};
  if (html) {
    fields = await readFields(context.request);
  }
  const token = csrfTokenFromRequest(context.request, fields);
  if (!validateCsrf(context, token)) {
    return html
      ? context.redirect('/admin/tiles?error=csrf', 303)
      : errorResponse(403, 'csrf', errorMessage('csrf'));
  }

  const target = await findAdminTile(id);
  if (!target) {
    return html
      ? context.redirect('/admin/tiles?error=not_found', 303)
      : errorResponse(404, 'not_found', '瓦片不存在。');
  }
  const back = (error: string) =>
    context.redirect(`/admin/tiles?world=${target.world}&error=${error}`, 303);
  if (html && stringField(fields, 'confirm') !== '1') {
    return back('confirm_required');
  }

  try {
    // A base tile is replaced visually by an overlay at the same coordinate.
    // Require the overlay to be removed first so an operator cannot delete the
    // wrong file while both are present.
    if (target.layer === 'base') {
      const overlay = await findTileAt(target.world, 'overlay', target.x, target.z);
      if (overlay) {
        return html
          ? back('overlay_first')
          : errorResponse(409, 'conflict', '同一坐标存在覆盖层，请先删除覆盖层后再删除基础层。');
      }
    }
    const removedObject = await deleteTileObject(target.object_key);
    if (!removedObject) {
      return html
        ? back('storage')
        : errorResponse(500, 'server_error', '瓦片存储清理失败，已保留数据库记录以便重试。');
    }
    const removed = await runtimeEnv.DB.prepare('DELETE FROM tiles WHERE id = ? AND etag = ?')
      .bind(target.id, target.etag)
      .run();
    if ((removed.meta?.changes ?? 0) !== 1) {
      return html
        ? back('conflict')
        : errorResponse(409, 'conflict', '瓦片已被其他请求更新或删除，请刷新后重试。');
    }
    if (html) return context.redirect(`/admin/tiles?world=${target.world}&result=deleted`, 303);
    return json({ ok: true, id: target.id });
  } catch (error) {
    console.error('Tile delete failed', error);
    return html ? back('server_error') : errorResponse(500, 'server_error', '瓦片删除失败，请稍后重试。');
  }
}

export const DELETE: APIRoute = (context) => removeTile(context);
export const POST: APIRoute = (context) => removeTile(context);
