import type { APIRoute } from 'astro';
import { errorResponse, json } from '../../../../lib/http';
import { listVisibleMarkers, serializeMarker, isWorld } from '../../../../lib/map';
import { validateMarkerInput } from '../../../../lib/markers';
import { runtimeEnv } from '../../../../lib/env';
import {
  invalidJsonResponse,
  readJsonObject,
  requireMarkerWriteAccess,
} from '../../../../lib/marker-api';

export const GET: APIRoute = async ({ url, locals }) => {
  const world = url.searchParams.get('world');
  if (!isWorld(world)) {
    return errorResponse(400, 'invalid_input', '未知的地图维度。');
  }
  try {
    const rows = await listVisibleMarkers(world, locals.user);
    return json({ world, markers: rows.map((row) => serializeMarker(row, locals.user)) });
  } catch (error) {
    console.error('Marker list failed', error);
    return errorResponse(500, 'server_error', '标注暂时不可用。');
  }
};

export const POST: APIRoute = async (context) => {
  const denied = requireMarkerWriteAccess(context);
  if (denied) return denied;
  const body = await readJsonObject(context.request);
  if (!body) return invalidJsonResponse();

  const validation = validateMarkerInput(body);
  if (!validation.value) {
    return errorResponse(422, 'invalid_input', '请检查标注内容。', validation.errors);
  }

  const marker = validation.value;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await runtimeEnv.DB.prepare(
      `INSERT INTO markers
         (id, world, x, z, title, description, category, icon, is_public, owner_id, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(
        id,
        marker.world,
        marker.x,
        marker.z,
        marker.title,
        marker.description,
        marker.category,
        marker.icon,
        marker.isPublic ? 1 : 0,
        context.locals.user!.id,
        now,
        now,
      )
      .run();

    const row = await runtimeEnv.DB.prepare(
      `SELECT m.id, m.world, m.x, m.z, m.title, m.description, m.category, m.icon,
              m.is_public, m.owner_id, m.is_demo, m.created_at, m.updated_at,
              u.username AS owner_username
       FROM markers m JOIN users u ON u.id = m.owner_id WHERE m.id = ?`,
    )
      .bind(id)
      .first<Parameters<typeof serializeMarker>[0]>();
    if (!row) {
      return errorResponse(500, 'server_error', '标注已创建但无法读取。');
    }
    return json({ marker: serializeMarker(row, context.locals.user) }, 201);
  } catch (error) {
    console.error('Marker create failed', error);
    return errorResponse(500, 'server_error', '标注创建失败。');
  }
};

