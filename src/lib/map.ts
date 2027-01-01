import type { AuthUser } from './auth/types';
import { runtimeEnv } from './env';
import {
  type MarkerRow,
  type MarkerView,
  type TileRow,
  type TileView,
  type World,
} from './map-schema';

export * from './map-schema';

export function canViewMarker(row: Pick<MarkerRow, 'owner_id' | 'is_public'>, user: AuthUser | null): boolean {
  if (row.is_public === 1) return true;
  if (!user) return false;
  return (
    user.id === row.owner_id ||
    user.role === 'admin' ||
    user.role === 'owner'
  );
}

export function canManageMarker(row: Pick<MarkerRow, 'owner_id'>, user: AuthUser | null): boolean {
  if (!user) return false;
  return user.id === row.owner_id || user.role === 'admin' || user.role === 'owner';
}

export function serializeMarker(row: MarkerRow, user: AuthUser | null): MarkerView {
  return {
    id: row.id,
    world: row.world,
    x: row.x,
    z: row.z,
    title: row.title,
    description: row.description,
    category: row.category,
    icon: row.icon,
    isPublic: row.is_public === 1,
    ownerId: row.owner_id,
    ownerUsername: row.owner_username,
    isDemo: row.is_demo === 1,
    canEdit: canManageMarker(row, user),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getEffectiveTiles(world: World): Promise<TileView[]> {
  const result = await runtimeEnv.DB.prepare(
    `SELECT id, world, layer, x, z, width, height, etag, is_demo
     FROM tiles
     WHERE world = ?
     ORDER BY x, z, layer`,
  )
    .bind(world)
    .all<TileRow>();

  const effective = new Map<string, TileRow>();
  for (const tile of result.results ?? []) {
    const key = `${tile.x}:${tile.z}`;
    const current = effective.get(key);
    if (!current || tile.layer === 'overlay') effective.set(key, tile);
  }

  return [...effective.values()]
    .sort((left, right) => left.x - right.x || left.z - right.z)
    .map((tile) => ({
      id: tile.id,
      world: tile.world,
      layer: tile.layer,
      x: tile.x,
      z: tile.z,
      width: tile.width,
      height: tile.height,
      etag: tile.etag,
      isDemo: tile.is_demo === 1,
      url: `/media/tiles/${encodeURIComponent(tile.id)}?v=${encodeURIComponent(tile.etag)}`,
    }));
}

export async function findTile(id: string) {
  return runtimeEnv.DB.prepare(
    'SELECT id, world, layer, x, z, width, height, object_key, etag, is_demo FROM tiles WHERE id = ?',
  )
    .bind(id)
    .first<TileRow & { object_key: string }>();
}

export async function listVisibleMarkers(world: World, user: AuthUser | null): Promise<MarkerRow[]> {
  const select = `SELECT m.id, m.world, m.x, m.z, m.title, m.description, m.category, m.icon,
                         m.is_public, m.owner_id, m.is_demo, m.created_at, m.updated_at,
                         u.username AS owner_username
                  FROM markers m
                  JOIN users u ON u.id = m.owner_id`;
  const order = 'ORDER BY m.created_at ASC, m.id ASC';

  if (!user) {
    const result = await runtimeEnv.DB.prepare(
      `${select} WHERE m.world = ? AND m.is_public = 1 ${order}`,
    )
      .bind(world)
      .all<MarkerRow>();
    return result.results ?? [];
  }

  if (user.role === 'admin' || user.role === 'owner') {
    const result = await runtimeEnv.DB.prepare(`${select} WHERE m.world = ? ${order}`)
      .bind(world)
      .all<MarkerRow>();
    return result.results ?? [];
  }

  const result = await runtimeEnv.DB.prepare(
    `${select} WHERE m.world = ? AND (m.is_public = 1 OR m.owner_id = ?) ${order}`,
  )
    .bind(world, user.id)
    .all<MarkerRow>();
  return result.results ?? [];
}

export async function findMarker(id: string): Promise<MarkerRow | null> {
  return runtimeEnv.DB.prepare(
    `SELECT m.id, m.world, m.x, m.z, m.title, m.description, m.category, m.icon,
            m.is_public, m.owner_id, m.is_demo, m.created_at, m.updated_at,
            u.username AS owner_username
     FROM markers m
     JOIN users u ON u.id = m.owner_id
     WHERE m.id = ?`,
  )
    .bind(id)
    .first<MarkerRow>();
}
