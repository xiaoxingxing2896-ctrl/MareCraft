import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { findTile } from '../../../lib/map';

export const GET: APIRoute = async ({ params, request }) => {
  const id = params.id;
  if (!id) return new Response('Not found', { status: 404 });

  let tile: Awaited<ReturnType<typeof findTile>> = null;
  try {
    tile = await findTile(id);
  } catch (error) {
    console.error('Tile lookup failed', error);
    return new Response('Tile unavailable', { status: 500 });
  }
  if (!tile) return new Response('Not found', { status: 404 });

  try {
    const object = await runtimeEnv.MEDIA.get(tile.object_key);
    if (!object) return new Response('Not found', { status: 404 });

    const etag = `"${tile.etag.replaceAll('"', '')}"`;
    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch === etag || ifNoneMatch === '*') {
      return new Response(null, {
        status: 304,
        headers: { etag, 'cache-control': 'public, max-age=31536000, immutable' },
      });
    }

    return new Response(object.body, {
      headers: {
        'content-type': 'image/png',
        'content-length': String(object.size),
        'cache-control': 'public, max-age=31536000, immutable',
        etag,
        'content-disposition': 'inline',
      },
    });
  } catch (error) {
    console.error('Tile read failed', error);
    return new Response('Tile unavailable', { status: 500 });
  }
};

