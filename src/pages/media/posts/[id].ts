import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { findPhoto } from '../../../lib/posts';

export const GET: APIRoute = async ({ params, request }) => {
  const id = params.id;
  if (!id) return new Response('Not found', { status: 404 });
  let photo: Awaited<ReturnType<typeof findPhoto>> = null;
  try {
    photo = await findPhoto(id);
  } catch (error) {
    console.error('Post photo lookup failed', error);
    return new Response('Photo unavailable', { status: 500 });
  }
  if (!photo) return new Response('Not found', { status: 404 });

  try {
    const object = await runtimeEnv.MEDIA.get(photo.object_key);
    if (!object) return new Response('Not found', { status: 404 });
    const etag = `"${photo.photo_hash}"`;
    if (request.headers.get('if-none-match') === etag || request.headers.get('if-none-match') === '*') {
      return new Response(null, {
        status: 304,
        headers: {
          etag,
          'cache-control': 'public, max-age=86400, stale-while-revalidate=0',
        },
      });
    }
    return new Response(object.body, {
      headers: {
        'content-type': photo.content_type,
        'content-length': String(object.size),
        'cache-control': 'public, max-age=86400, stale-while-revalidate=0',
        etag,
        'content-disposition': 'inline',
      },
    });
  } catch (error) {
    console.error('Post photo read failed', error);
    return new Response('Photo unavailable', { status: 500 });
  }
};

