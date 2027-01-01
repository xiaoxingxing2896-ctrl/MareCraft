import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';

const baseURL = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:4321';
const password = 'McMapTest123';
const privateMarkerId = 'demo-marker-overworld-private-base';
const ownerDemoMarkerId = 'demo-marker-overworld-building';

async function login(context: APIRequestContext, email: string): Promise<string> {
  const response = await context.post('/api/auth/login', {
    headers: { accept: 'application/json' },
    data: { email, password },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).csrfToken;
}

async function newSession(email: string) {
  const context = await playwrightRequest.newContext({ baseURL });
  const csrfToken = await login(context, email);
  return { context, csrfToken };
}

const writeHeaders = (csrfToken: string) => ({
  accept: 'application/json',
  'content-type': 'application/json',
  'x-csrf-token': csrfToken,
});

test.describe('Phase 3 map APIs', () => {
  test('tile manifest prefers overlays, serves PNG from R2 with ETag caching, and rejects invalid worlds', async () => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const response = await context.get('/api/map/tiles?world=overworld');
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.world).toBe('overworld');
      expect(body.tiles).toHaveLength(4);
      expect(body.tiles.every((tile: { isDemo: boolean }) => tile.isDemo)).toBe(true);

      const atOrigin = body.tiles.filter((tile: { x: number; z: number }) => tile.x === 0 && tile.z === 0);
      expect(atOrigin).toHaveLength(1);
      expect(atOrigin[0].layer).toBe('overlay');
      expect(
        body.tiles.some(
          (tile: { x: number; z: number; layer: string }) =>
            tile.x === -1024 && tile.z === -1024 && tile.layer === 'base',
        ),
      ).toBe(true);

      const image = await context.get(atOrigin[0].url);
      expect(image.status()).toBe(200);
      expect(image.headers()['content-type']).toContain('image/png');
      expect(image.headers()['cache-control']).toContain('max-age=31536000');
      expect(image.headers()['cache-control']).toContain('immutable');
      const etag = image.headers()['etag'];
      expect(etag).toBeTruthy();
      const bytes = await image.body();
      expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

      const notModified = await context.get(atOrigin[0].url, { headers: { 'if-none-match': etag } });
      expect(notModified.status()).toBe(304);

      expect((await context.get('/api/map/tiles?world=moon')).status()).toBe(400);
      expect((await context.get('/media/tiles/missing-tile-id')).status()).toBe(404);
    } finally {
      await context.dispose();
    }
  });

  test('guest, player, admin and owner visibility follows public/private marker rules', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    try {
      const guestResponse = await guest.get('/api/map/markers?world=overworld');
      expect(guestResponse.status()).toBe(200);
      const guestMarkers = (await guestResponse.json()).markers;
      expect(guestMarkers).toHaveLength(5);
      expect(guestMarkers.every((marker: { isPublic: boolean }) => marker.isPublic)).toBe(true);
      expect(guestMarkers.some((marker: { id: string }) => marker.id === privateMarkerId)).toBe(false);
      expect((await guest.get(`/api/map/markers/${privateMarkerId}`)).status()).toBe(404);

      const userMarkers = (await (await user.context.get('/api/map/markers?world=overworld')).json()).markers;
      const userPrivate = userMarkers.find((marker: { id: string }) => marker.id === privateMarkerId);
      expect(userPrivate).toBeTruthy();
      expect(userPrivate.isPublic).toBe(false);
      expect(userPrivate.ownerUsername).toBe('test_user');
      expect(userPrivate.canEdit).toBe(true);
      expect(userMarkers.find((marker: { id: string }) => marker.id === ownerDemoMarkerId).canEdit).toBe(false);
      expect((await user.context.get(`/api/map/markers/${privateMarkerId}`)).status()).toBe(200);

      for (const session of [admin, owner]) {
        const markers = (await (await session.context.get('/api/map/markers?world=overworld')).json()).markers;
        expect(markers.some((marker: { id: string }) => marker.id === privateMarkerId)).toBe(true);
        expect(markers.every((marker: { canEdit: boolean }) => marker.canEdit)).toBe(true);
        expect((await session.context.get(`/api/map/markers/${privateMarkerId}`)).status()).toBe(200);
      }

      expect((await guest.get('/api/map/markers?world=moon')).status()).toBe(400);
    } finally {
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose(), owner.context.dispose()]);
    }
  });

  test('marker CRUD enforces CSRF, validation, ownership and privacy and never marks new rows as DEMO', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const createdBody = {
      world: 'overworld',
      x: 123,
      z: -45,
      title: `E2E 玩家标注 ${Date.now()}`,
      description: '自动化测试创建的普通标注',
      category: 'base',
      icon: '⌂',
      isPublic: true,
    };
    let createdId = '';
    try {
      const noCsrf = await user.context.post('/api/map/markers', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: createdBody,
      });
      expect(noCsrf.status()).toBe(403);
      expect((await noCsrf.json()).error.code).toBe('csrf');

      const invalid = await user.context.post('/api/map/markers', {
        headers: writeHeaders(user.csrfToken),
        data: { ...createdBody, x: 1.5, title: '   ' },
      });
      expect(invalid.status()).toBe(422);
      const invalidFields = (await invalid.json()).error.fields;
      expect(invalidFields.x).toBeTruthy();
      expect(invalidFields.title).toBeTruthy();

      const created = await user.context.post('/api/map/markers', {
        headers: writeHeaders(user.csrfToken),
        data: createdBody,
      });
      expect(created.status()).toBe(201);
      const marker = (await created.json()).marker;
      createdId = marker.id;
      expect(marker).toMatchObject({
        world: 'overworld',
        x: 123,
        z: -45,
        title: createdBody.title,
        category: 'base',
        isPublic: true,
        isDemo: false,
        ownerUsername: 'test_user',
        canEdit: true,
      });

      expect((await guest.get(`/api/map/markers/${createdId}`)).status()).toBe(200);

      const forbidden = await user.context.patch(`/api/map/markers/${ownerDemoMarkerId}`, {
        headers: writeHeaders(user.csrfToken),
        data: { title: '不应被普通玩家修改' },
      });
      expect(forbidden.status()).toBe(403);
      expect((await forbidden.json()).error.code).toBe('forbidden');
      expect((await guest.get(`/api/map/markers/${ownerDemoMarkerId}`)).status()).toBe(200);

      const noCsrfPatch = await user.context.patch(`/api/map/markers/${createdId}`, {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: { title: 'no csrf' },
      });
      expect(noCsrfPatch.status()).toBe(403);
      const noCsrfDelete = await user.context.delete(`/api/map/markers/${createdId}`);
      expect(noCsrfDelete.status()).toBe(403);
      expect((await user.context.delete(`/api/map/markers/${createdId}`, { headers: { 'x-csrf-token': 'wrong' } })).status()).toBe(403);

      const updatedTitle = `${createdBody.title} 已更新`;
      const updated = await user.context.patch(`/api/map/markers/${createdId}`, {
        headers: writeHeaders(user.csrfToken),
        data: { title: updatedTitle, z: -46, isPublic: false },
      });
      expect(updated.status()).toBe(200);
      const updatedMarker = (await updated.json()).marker;
      expect(updatedMarker).toMatchObject({
        id: createdId,
        title: updatedTitle,
        x: 123,
        z: -46,
        isPublic: false,
        isDemo: false,
        category: 'base',
        ownerUsername: 'test_user',
      });
      expect((await guest.get(`/api/map/markers/${createdId}`)).status()).toBe(404);
      expect((await admin.context.get(`/api/map/markers/${createdId}`)).status()).toBe(200);

      const deleted = await user.context.delete(`/api/map/markers/${createdId}`, {
        headers: { 'x-csrf-token': user.csrfToken },
      });
      expect(deleted.status()).toBe(200);
      expect((await user.context.get(`/api/map/markers/${createdId}`)).status()).toBe(404);
      createdId = '';
    } finally {
      if (createdId) {
        await user.context.delete(`/api/map/markers/${createdId}`, {
          headers: { 'x-csrf-token': user.csrfToken },
        });
      }
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose()]);
    }
  });

  test('private markers owned by another account return 404 to normal players and reject unauthenticated writes', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const privateBody = {
      world: 'overworld',
      x: 777,
      z: 888,
      title: `E2E 管理员私有标注 ${Date.now()}`,
      description: '只用于验证私有标注权限',
      category: 'other',
      icon: '',
      isPublic: false,
    };
    let createdId = '';
    try {
      const created = await admin.context.post('/api/map/markers', {
        headers: writeHeaders(admin.csrfToken),
        data: privateBody,
      });
      expect(created.status()).toBe(201);
      createdId = (await created.json()).marker.id;

      expect((await guest.get(`/api/map/markers/${createdId}`)).status()).toBe(404);
      expect((await user.context.get(`/api/map/markers/${createdId}`)).status()).toBe(404);
      expect(
        (await user.context.patch(`/api/map/markers/${createdId}`, {
          headers: writeHeaders(user.csrfToken),
          data: { title: '不应成功' },
        })).status(),
      ).toBe(404);
      expect(
        (await user.context.delete(`/api/map/markers/${createdId}`, {
          headers: { 'x-csrf-token': user.csrfToken },
        })).status(),
      ).toBe(404);
      expect((await admin.context.get(`/api/map/markers/${createdId}`)).status()).toBe(200);

      expect(
        (await guest.patch(`/api/map/markers/${createdId}`, {
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          data: { title: 'unauthenticated' },
        })).status(),
      ).toBe(401);
      expect((await guest.delete(`/api/map/markers/${createdId}`)).status()).toBe(401);

      const adminDelete = await admin.context.delete(`/api/map/markers/${createdId}`, {
        headers: { 'x-csrf-token': admin.csrfToken },
      });
      expect(adminDelete.status()).toBe(200);
      createdId = '';
    } finally {
      if (createdId) {
        await admin.context.delete(`/api/map/markers/${createdId}`, {
          headers: { 'x-csrf-token': admin.csrfToken },
        });
      }
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose()]);
    }
  });
});

