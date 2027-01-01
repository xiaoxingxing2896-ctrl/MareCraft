import type { APIRoute } from 'astro';
import { errorResponse, json } from '../../../lib/http';
import { getEffectiveTiles, isWorld } from '../../../lib/map';

export const GET: APIRoute = async ({ url }) => {
  const world = url.searchParams.get('world');
  if (!isWorld(world)) {
    return errorResponse(400, 'invalid_input', '未知的地图维度。');
  }
  try {
    const tiles = await getEffectiveTiles(world);
    return json({ world, tiles });
  } catch (error) {
    console.error('Tile manifest failed', error);
    return errorResponse(500, 'server_error', '瓦片清单暂时不可用。');
  }
};

