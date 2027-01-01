import type { APIRoute } from 'astro';
import { runtimeEnv } from '../../../lib/env';
import { findWikiImage } from '../../../lib/wiki-store';

export const GET: APIRoute = async ({ params, request }) => {
  const id = params.id;
  if (!id) return new Response('Not found', { status: 404 });
  let image: Awaited<ReturnType<typeof findWikiImage>> = null;
  try {
    image = await findWikiImage(id);
  } catch (error) {
    console.error('Wiki image lookup failed', error);
    return new Response('Image unavailable', { status: 500 });
  }
  if (!image) return new Response('Not found', { status: 404 });
  try {
    const object = await runtimeEnv.MEDIA.get(image.object_key);
    if (!object) return new Response('Not found', { status: 404 });
    const etag = `"${image.etag}"`;
    if (request.headers.get('if-none-match') === etag || request.headers.get('if-none-match') === '*') {
      return new Response(null, {
        status: 304,
        headers: { etag, 'cache-control': 'public, max-age=86400, stale-while-revalidate=0' },
      });
    }
    return new Response(object.body, {
      headers: {
        'content-type': image.content_type,
        'content-length': String(object.size),
        'cache-control': 'public, max-age=86400, stale-while-revalidate=0',
        etag,
        'content-disposition': 'inline',
      },
    });
  } catch (error) {
    console.error('Wiki image read failed', error);
    return new Response('Image unavailable', { status: 500 });
  }
};

