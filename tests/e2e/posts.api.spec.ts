import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import {
  baseURL,
  fixture,
  multiFileForm,
  newSession,
  writeHeaders,
} from '../helpers/api-session';
import { MAX_PHOTO_BYTES } from '../../src/lib/post-validation';

type PhotoPayload = { name: string; mimeType: string; buffer: Buffer };

async function createPost(
  context: APIRequestContext,
  csrfToken: string,
  fields: { title: string; body: string },
  photo?: PhotoPayload,
) {
  return context.post('/api/posts', {
    headers: writeHeaders(csrfToken),
    multipart: photo ? { ...fields, photos: photo } : fields,
  });
}

async function deletePost(
  context: APIRequestContext,
  csrfToken: string,
  id: string,
): Promise<void> {
  await context.delete(`/api/posts/${id}`, { headers: writeHeaders(csrfToken) });
}

test.describe('Phase 4 community API', () => {
  test('guest and missing-CSRF writes are rejected; text limits, single-image requests, spoofing, oversize and real PNG/JPEG/WebP validation are enforced', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const createdIds: string[] = [];
    try {
      const unauth = await guest.post('/api/posts', { multipart: { title: '游客', body: '不应成功' } });
      expect(unauth.status()).toBe(401);
      const noCsrf = await user.context.post('/api/posts', { multipart: { title: '缺 CSRF', body: '不应成功' } });
      expect(noCsrf.status()).toBe(403);
      expect((await noCsrf.json()).error.code).toBe('csrf');

      const longTitle = await createPost(user.context, user.csrfToken, {
        title: '标'.repeat(81),
        body: '正文',
      });
      expect(longTitle.status()).toBe(422);
      expect((await longTitle.json()).error.fields.title).toBeTruthy();

      const longBody = await createPost(user.context, user.csrfToken, {
        title: '标题',
        body: '文'.repeat(5001),
      });
      expect(longBody.status()).toBe(422);
      expect((await longBody.json()).error.fields.body).toBeTruthy();

      const fake = await createPost(user.context, user.csrfToken, { title: '伪造 PNG', body: '不应入库' }, {
        name: 'fake.png',
        mimeType: 'image/png',
        buffer: Buffer.from('this is not an image'),
      });
      expect(fake.status()).toBe(415);
      expect((await fake.json()).error.fields.photos).toBeTruthy();

      const svg = await createPost(user.context, user.csrfToken, { title: '伪造 SVG', body: '不应入库' }, {
        name: 'evil.png',
        mimeType: 'image/png',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      });
      expect(svg.status()).toBe(415);

      const svgMime = await createPost(user.context, user.csrfToken, { title: 'SVG MIME', body: '不应入库' }, {
        name: 'evil.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      });
      expect(svgMime.status()).toBe(415);

      const twoFiles = await user.context.post('/api/posts', {
        headers: writeHeaders(user.csrfToken),
        multipart: multiFileForm(
          { title: '两张图', body: '单图请求' },
          [
            { name: 'one.png', mimeType: 'image/png', buffer: fixture('sample.png') },
            { name: 'two.png', mimeType: 'image/png', buffer: fixture('sample.png') },
          ],
        ),
      });
      expect(twoFiles.status()).toBe(422);
      expect((await twoFiles.json()).error.fields.photos).toContain('一张');

      const huge = await createPost(user.context, user.csrfToken, { title: '超大文件', body: '不应入库' }, {
        name: 'huge.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(MAX_PHOTO_BYTES + 1, 1),
      });
      expect(huge.status()).toBe(413);
      expect((await huge.json()).error.fields.photos).toContain('10 MB');

      const xssTitle = 'DEMO 格式与 XSS <script>alert(1)</script>';
      const xssBody = '正文 <img src=x onerror="alert(1)">\n第二行 & 纯文本';
      const formats: Array<[string, 'sample.png' | 'sample.jpg' | 'sample.webp', string, string]> = [
        ['looks-like-text.txt', 'sample.png', 'image/png', 'text/plain'],
        ['sample.jpg', 'sample.jpg', 'image/jpeg', 'image/jpeg'],
        ['sample.webp', 'sample.webp', 'image/webp', 'image/webp'],
      ];

      let firstPhotoUrl = '';
      for (const [name, file, expectedType, mimeType] of formats) {
        const response = await createPost(user.context, user.csrfToken, { title: xssTitle, body: xssBody }, {
          name,
          mimeType,
          buffer: fixture(file),
        });
        expect(response.status()).toBe(201);
        const body = await response.json();
        createdIds.push(body.post.id);
        expect(body.post.title).toBe(xssTitle);
        expect(body.post.body).toBe(xssBody);
        expect(body.post.isDemo).toBe(false);
        expect(body.photoCount).toBe(1);
        expect(body.photos[0]).toMatchObject({
          contentType: expectedType,
          width: 32,
          height: 24,
        });
        if (!firstPhotoUrl) firstPhotoUrl = body.photos[0].url;
      }

      const image = await guest.get(firstPhotoUrl);
      expect(image.status()).toBe(200);
      expect(image.headers()['content-type']).toBe('image/png');
      expect(image.headers()['cache-control']).toContain('max-age=86400');
      const etag = image.headers()['etag'];
      expect(etag).toBeTruthy();
      const bytes = await image.body();
      expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      const cached = await guest.get(firstPhotoUrl, { headers: { 'if-none-match': etag } });
      expect(cached.status()).toBe(304);
    } finally {
      for (const id of createdIds) await deletePost(user.context, user.csrfToken, id);
      await Promise.all([guest.dispose(), user.context.dispose()]);
    }
  });

  test('authors, admins and owners can manage posts while other users receive 403; versions increment and CSRF is required', async () => {
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    const createdIds: string[] = [];
    try {
      const userCreated = await createPost(user.context, user.csrfToken, {
        title: `E2E 用户记录 ${Date.now()}`,
        body: '用户创建的正文',
      });
      expect(userCreated.status()).toBe(201);
      const userPost = (await userCreated.json()).post;
      createdIds.push(userPost.id);
      expect(userPost.version).toBe(1);

      const adminPhoto = await createPost(admin.context, admin.csrfToken, {
        title: `E2E 管理员记录 ${Date.now()}`,
        body: '管理员创建的正文',
      }, {
        name: 'admin.png',
        mimeType: 'image/png',
        buffer: fixture('sample.png'),
      });
      expect(adminPhoto.status()).toBe(201);
      const adminBody = await adminPhoto.json();
      const adminPost = adminBody.post;
      const adminPhotoId = adminBody.photos[0].id;
      const adminPhotoUrl = adminBody.photos[0].url;
      createdIds.push(adminPost.id);

      const forbiddenEdit = await user.context.patch(`/api/posts/${adminPost.id}`, {
        headers: writeHeaders(user.csrfToken),
        multipart: { title: '不应成功', body: '不应成功' },
      });
      expect(forbiddenEdit.status()).toBe(403);
      const forbiddenDelete = await user.context.delete(`/api/posts/${adminPost.id}`, {
        headers: writeHeaders(user.csrfToken),
      });
      expect(forbiddenDelete.status()).toBe(403);
      const forbiddenPhotoDelete = await user.context.delete(
        `/api/posts/${adminPost.id}/photos/${adminPhotoId}`,
        { headers: writeHeaders(user.csrfToken) },
      );
      expect(forbiddenPhotoDelete.status()).toBe(403);
      expect((await user.context.get(adminPhotoUrl)).status()).toBe(200);

      const adminEdit = await admin.context.patch(`/api/posts/${userPost.id}`, {
        headers: writeHeaders(admin.csrfToken),
        multipart: { title: '管理员改过的标题', body: '管理员改过的正文' },
      });
      expect(adminEdit.status()).toBe(200);
      const adminEdited = (await adminEdit.json()).post;
      expect(adminEdited.title).toBe('管理员改过的标题');
      expect(adminEdited.version).toBe(2);

      const noCsrf = await user.context.patch(`/api/posts/${userPost.id}`, {
        multipart: { title: '不应成功', body: '不应成功' },
      });
      expect(noCsrf.status()).toBe(403);
      const invalidEdit = await user.context.patch(`/api/posts/${userPost.id}`, {
        headers: writeHeaders(user.csrfToken),
        multipart: { title: '标'.repeat(81), body: '正文' },
      });
      expect(invalidEdit.status()).toBe(422);
      const noCsrfDeletePhoto = await admin.context.delete(
        `/api/posts/${adminPost.id}/photos/${adminPhotoId}`,
      );
      expect(noCsrfDeletePhoto.status()).toBe(403);

      const ownerEdit = await owner.context.patch(`/api/posts/${userPost.id}`, {
        headers: writeHeaders(owner.csrfToken),
        multipart: { title: '所有者改过的标题', body: '所有者也可以管理' },
      });
      expect(ownerEdit.status()).toBe(200);
      expect((await ownerEdit.json()).post.version).toBe(3);

      const userOwnEdit = await user.context.patch(`/api/posts/${userPost.id}`, {
        headers: writeHeaders(user.csrfToken),
        multipart: { title: '作者改回的标题', body: '作者也可以管理' },
      });
      expect(userOwnEdit.status()).toBe(200);
      expect((await userOwnEdit.json()).post.version).toBe(4);

      const adminDelete = await admin.context.delete(`/api/posts/${adminPost.id}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(adminDelete.status()).toBe(200);
      expect((await admin.context.get(`/api/posts/${adminPost.id}`)).status()).toBe(404);
      expect((await admin.context.get(adminPhotoUrl)).status()).toBe(404);
      createdIds.splice(createdIds.indexOf(adminPost.id), 1);

      const userDelete = await user.context.delete(`/api/posts/${userPost.id}`, {
        headers: writeHeaders(user.csrfToken),
      });
      expect(userDelete.status()).toBe(200);
      createdIds.splice(createdIds.indexOf(userPost.id), 1);
    } finally {
      for (const id of createdIds) await deletePost(admin.context, admin.csrfToken, id);
      await Promise.all([user.context.dispose(), admin.context.dispose(), owner.context.dispose()]);
    }
  });

  test('one image is accepted per request, the 12-image limit is enforced, deleting a photo reopens capacity and deleting a post removes every photo', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    let postId = '';
    try {
      const created = await createPost(user.context, user.csrfToken, {
        title: `E2E 图片上限 ${Date.now()}`,
        body: '检查单图、12 张上限与级联清理',
      });
      expect(created.status()).toBe(201);
      postId = (await created.json()).post.id;

      const photoIds: string[] = [];
      const photoUrls: string[] = [];
      for (let index = 0; index < 12; index += 1) {
        const appended = await user.context.post(`/api/posts/${postId}/photos`, {
          headers: writeHeaders(user.csrfToken),
          multipart: {
            photos: { name: `photo-${index}.png`, mimeType: 'image/png', buffer: fixture('sample.png') },
          },
        });
        expect(appended.status()).toBe(201);
        const body = await appended.json();
        expect(body.photoCount).toBe(index + 1);
        photoIds.push(body.photos[0].id);
        photoUrls.push(body.photos[0].url);
      }

      const thirteenth = await user.context.post(`/api/posts/${postId}/photos`, {
        headers: writeHeaders(user.csrfToken),
        multipart: {
          photos: { name: '13.png', mimeType: 'image/png', buffer: fixture('sample.png') },
        },
      });
      expect(thirteenth.status()).toBe(422);
      expect((await thirteenth.json()).error.fields.photos).toContain('12');

      const twoPhotos = await user.context.post(`/api/posts/${postId}/photos`, {
        headers: writeHeaders(user.csrfToken),
        multipart: multiFileForm({}, [
          { name: 'a.png', mimeType: 'image/png', buffer: fixture('sample.png') },
          { name: 'b.png', mimeType: 'image/png', buffer: fixture('sample.png') },
        ]),
      });
      expect(twoPhotos.status()).toBe(422);
      expect((await twoPhotos.json()).error.fields.photos).toContain('一张');

      const noCsrfDelete = await user.context.delete(
        `/api/posts/${postId}/photos/${photoIds[0]}`,
      );
      expect(noCsrfDelete.status()).toBe(403);
      expect((await guest.get(photoUrls[0])).status()).toBe(200);

      const deletedPhoto = await user.context.delete(
        `/api/posts/${postId}/photos/${photoIds[0]}`,
        { headers: writeHeaders(user.csrfToken) },
      );
      expect(deletedPhoto.status()).toBe(200);
      expect((await deletedPhoto.json()).remainingPhotos).toBe(11);
      expect((await guest.get(photoUrls[0])).status()).toBe(404);

      const refilled = await user.context.post(`/api/posts/${postId}/photos`, {
        headers: writeHeaders(user.csrfToken),
        multipart: {
          photos: { name: 'refill.png', mimeType: 'image/png', buffer: fixture('sample.png') },
        },
      });
      expect(refilled.status()).toBe(201);
      const refillBody = await refilled.json();
      expect(refillBody.photoCount).toBe(12);
      photoUrls.push(refillBody.photos[0].url);

      const deletedPostId = postId;
      const deletedPost = await user.context.delete(`/api/posts/${postId}`, {
        headers: writeHeaders(user.csrfToken),
      });
      expect(deletedPost.status()).toBe(200);
      postId = '';
      expect((await guest.get(`/api/posts/${deletedPostId}`)).status()).toBe(404);
      for (const url of photoUrls) expect((await guest.get(url)).status()).toBe(404);
      expect((await user.context.get('/api/posts')).status()).toBe(200);
    } finally {
      if (postId) await deletePost(user.context, user.csrfToken, postId);
      await Promise.all([guest.dispose(), user.context.dispose()]);
    }
  });
});
