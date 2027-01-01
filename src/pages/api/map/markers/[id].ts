import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { errorResponse, json } from '../../../../lib/http';
import {
  canManageMarker,
  canViewMarker,
  findMarker,
  serializeMarker,
} from '../../../../lib/map';
import { validateMarkerInput } from '../../../../lib/markers';
import {
  invalidJsonResponse,
  markerForbidden,
  markerNotFound,
  readJsonObject,
  requireMarkerWriteAccess,
} from '../../../../lib/marker-api';

export const GET: APIRoute = async ({ params, locals }) => {
  const id = params.id;
  if (!id) return markerNotFound();
  try {
    const row = await findMarker(id);
    if (!row || !canViewMarker(row, locals.user)) return markerNotFound();
    return json({ marker: serializeMarker(row, locals.user) });
  } catch (error) {
    console.error('Marker read failed', error);
    return errorResponse(500, 'server_error', '标注暂时不可用。');
  }
};

export const PATCH: APIRoute = async (context) => {
  const id = context.params.id;
  if (!id) return markerNotFound();
  const denied = requireMarkerWriteAccess(context);
  if (denied) return denied;
  const body = await readJsonObject(context.request);
  if (!body) return invalidJsonResponse();

  try {
    const current = await findMarker(id);
    if (!current || !canViewMarker(current, context.locals.user)) return markerNotFound();
    if (!canManageMarker(current, context.locals.user)) return markerForbidden();

    const validation = validateMarkerInput(body, current);
    if (!validation.value) {
      return errorResponse(422, 'invalid_input', '请检查标注内容。', validation.errors);
    }
    const marker = validation.value;
    await runtimeEnv.DB.prepare(
      `UPDATE markers
       SET world = ?, x = ?, z = ?, title = ?, description = ?, category = ?,
           icon = ?, is_public = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(
        marker.world,
        marker.x,
        marker.z,
        marker.title,
        marker.description,
        marker.category,
        marker.icon,
        marker.isPublic ? 1 : 0,
        new Date().toISOString(),
        id,
      )
      .run();

    const updated = await findMarker(id);
    if (!updated) return markerNotFound();
    return json({ marker: serializeMarker(updated, context.locals.user) });
  } catch (error) {
    console.error('Marker update failed', error);
    return errorResponse(500, 'server_error', '标注更新失败。');
  }
};

export const DELETE: APIRoute = async (context) => {
  const id = context.params.id;
  if (!id) return markerNotFound();
  const denied = requireMarkerWriteAccess(context);
  if (denied) return denied;

  try {
    const current = await findMarker(id);
    if (!current || !canViewMarker(current, context.locals.user)) return markerNotFound();
    if (!canManageMarker(current, context.locals.user)) return markerForbidden();
    await runtimeEnv.DB.prepare('DELETE FROM markers WHERE id = ?').bind(id).run();
    return json({ ok: true, id });
  } catch (error) {
    console.error('Marker delete failed', error);
    return errorResponse(500, 'server_error', '标注删除失败。');
  }
};

