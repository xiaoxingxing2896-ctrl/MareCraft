import { runtimeEnv } from './env';
import type { World } from './map-schema';
import type { TileLayer } from './tile-validation';

export interface AdminTileRow {
  id: string;
  world: World;
  layer: TileLayer;
  x: number;
  z: number;
  object_key: string;
  etag: string;
  width: number;
  height: number;
  uploaded_by: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface TileStatRow {
  world: World;
  layer: TileLayer;
  count: number;
}

const TILE_COLUMNS =
  'id, world, layer, x, z, object_key, etag, width, height, uploaded_by, is_demo, created_at, updated_at';

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

export async function listAdminTiles(world: World, search = ''): Promise<AdminTileRow[]> {
  const q = search.trim();
  const pattern = `%${escapeLike(q)}%`;
  const result = await runtimeEnv.DB.prepare(
    `SELECT ${TILE_COLUMNS}
     FROM tiles
     WHERE world = ?
       AND (? = '' OR object_key LIKE ? ESCAPE '\\'
            OR CAST(x AS TEXT) LIKE ? ESCAPE '\\'
            OR CAST(z AS TEXT) LIKE ? ESCAPE '\\'
            OR ('x' || x || '_z' || z || '.png') LIKE ? ESCAPE '\\')
     ORDER BY x ASC, z ASC, layer DESC`,
  )
    .bind(world, q, pattern, pattern, pattern, pattern)
    .all<AdminTileRow>();
  return result.results ?? [];
}

export async function listAllAdminTiles(search = ''): Promise<AdminTileRow[]> {
  const q = search.trim();
  const pattern = `%${escapeLike(q)}%`;
  const result = await runtimeEnv.DB.prepare(
    `SELECT ${TILE_COLUMNS}
     FROM tiles
     WHERE (? = '' OR object_key LIKE ? ESCAPE '\\'
            OR CAST(x AS TEXT) LIKE ? ESCAPE '\\'
            OR CAST(z AS TEXT) LIKE ? ESCAPE '\\'
            OR ('x' || x || '_z' || z || '.png') LIKE ? ESCAPE '\\')
     ORDER BY world ASC, x ASC, z ASC, layer DESC`,
  )
    .bind(q, pattern, pattern, pattern, pattern)
    .all<AdminTileRow>();
  return result.results ?? [];
}

export function serializeAdminTile(row: AdminTileRow) {
  return {
    id: row.id,
    world: row.world,
    layer: row.layer,
    x: row.x,
    z: row.z,
    width: row.width,
    height: row.height,
    etag: row.etag,
    isDemo: row.is_demo === 1,
    filename: row.object_key.split('/').pop() ?? row.object_key,
    url: `/media/tiles/${encodeURIComponent(row.id)}?v=${encodeURIComponent(row.etag)}`,
    updatedAt: row.updated_at,
  };
}

export async function findAdminTile(id: string): Promise<AdminTileRow | null> {
  return runtimeEnv.DB.prepare(`SELECT ${TILE_COLUMNS} FROM tiles WHERE id = ?`)
    .bind(id)
    .first<AdminTileRow>();
}

export async function findTileAt(
  world: World,
  layer: TileLayer,
  x: number,
  z: number,
): Promise<AdminTileRow | null> {
  return runtimeEnv.DB.prepare(
    `SELECT ${TILE_COLUMNS} FROM tiles WHERE world = ? AND layer = ? AND x = ? AND z = ?`,
  )
    .bind(world, layer, x, z)
    .first<AdminTileRow>();
}

export async function getTileStats(): Promise<TileStatRow[]> {
  const result = await runtimeEnv.DB.prepare(
    'SELECT world, layer, COUNT(*) AS count FROM tiles GROUP BY world, layer',
  ).all<TileStatRow>();
  return result.results ?? [];
}

export async function deleteTileObject(key: string, attempts = 2): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await runtimeEnv.MEDIA.delete(key);
      return true;
    } catch (error) {
      console.error('Tile R2 delete failed', { key, attempt: attempt + 1, error });
    }
  }
  return false;
}
