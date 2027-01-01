import { readFileSync } from 'node:fs';
import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import { baseURL, newSession, writeHeaders } from '../helpers/api-session';

const MAX_TILE_BYTES = 8 * 1024 * 1024;

function tileFixture(name: 'tile-1024.png' | 'tile-1024-alt.png' | 'tile-512.png'): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

async function uploadTile(
  context: APIRequestContext,
  csrfToken: string,
  input: {
    world?: string;
    layer?: string;
    name: string;
    buffer: Buffer;
    expectedEtag?: string;
    x?: string;
    z?: string;
  },
) {
  return context.post('/api/admin/tiles', {
    headers: writeHeaders(csrfToken),
    multipart: {
      world: input.world ?? 'overworld',
      layer: input.layer ?? 'base',
      tile: {
        name: input.name,
        mimeType: 'image/png',
        buffer: input.buffer,
      },
      ...(input.expectedEtag ? { expectedEtag: input.expectedEtag } : {}),
      ...(input.x ? { x: input.x } : {}),
      ...(input.z ? { z: input.z } : {}),
    },
  });
}

async function cleanupTiles(
  owner: { context: APIRequestContext; csrfToken: string },
  world: string,
  query: string,
) {
  const response = await owner.context.get(
    `/api/admin/tiles?world=${world}&q=${encodeURIComponent(query)}`,
  );
  if (response.status() !== 200) throw new Error(`Cleanup list failed with ${response.status()}`);
  const tiles = (await response.json()).tiles as Array<{ id: string; layer: string }>;
  for (const layer of ['overlay', 'base']) {
    for (const tile of tiles.filter((entry) => entry.layer === layer)) {
      const removed = await owner.context.delete(`/api/admin/tiles/${tile.id}`, {
        headers: writeHeaders(owner.csrfToken),
      });
      if (![200, 404].includes(removed.status())) {
        throw new Error(`Cleanup delete failed with ${removed.status()}`);
      }
    }
  }
  const verify = await owner.context.get(
    `/api/admin/tiles?world=${world}&q=${encodeURIComponent(query)}`,
  );
  const remaining = (await verify.json()).tiles as Array<{ id: string }>;
  if (remaining.length > 0) {
    throw new Error(`Cleanup left ${remaining.length} tile(s) at ${query}`);
  }
}

test.describe('Phase 6 tile administration API', () => {
  test('guest/user are denied and malformed uploads return clear 4xx errors without creating tiles', async () => {
    const guest = await playwrightRequest.newContext({
      baseURL,
      extraHTTPHeaders: {
        accept: 'application/json',
        'cf-connecting-ip': `tile-guest-${process.pid}-${Date.now()}`,
      },
    });
    expect((await guest.get('/api/admin/tiles?world=overworld')).status()).toBe(401);
    await guest.dispose();

    const user = await newSession('user@test.local');
    const owner = await newSession('owner@test.local');
    const userUpload = await uploadTile(user.context, user.csrfToken, {
      name: 'x7001_z7002.png',
      buffer: tileFixture('tile-1024.png'),
    });
    expect(userUpload.status()).toBe(403);
    expect((await userUpload.json()).error.code).toBe('forbidden');
    await user.context.dispose();

    try {
      const noCsrf = await owner.context.post('/api/admin/tiles', {
        multipart: {
          world: 'overworld',
          layer: 'base',
          tile: { name: 'x7001_z7002.png', mimeType: 'image/png', buffer: tileFixture('tile-1024.png') },
        },
      });
      expect(noCsrf.status()).toBe(403);

      const wrongName = await uploadTile(owner.context, owner.csrfToken, {
        name: 'not-a-tile.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(wrongName.status()).toBe(422);
      expect((await wrongName.json()).error.message).toContain('文件名');

      const wrongSize = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7001_z7002.png',
        buffer: tileFixture('tile-512.png'),
      });
      expect(wrongSize.status()).toBe(422);
      expect((await wrongSize.json()).error.message).toContain('1024×1024');

      const fake = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7001_z7002.png',
        buffer: Buffer.from('not really a png'),
      });
      expect(fake.status()).toBe(415);

      const oversized = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7001_z7002.png',
        buffer: Buffer.alloc(MAX_TILE_BYTES + 1),
      });
      expect(oversized.status()).toBe(413);
      expect((await oversized.json()).error.message).toContain('8 MB');

      const invalidLayer = await uploadTile(owner.context, owner.csrfToken, {
        layer: 'sky',
        name: 'x7001_z7002.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(invalidLayer.status()).toBe(422);

      const invalidWorld = await uploadTile(owner.context, owner.csrfToken, {
        world: 'moon',
        name: 'x7001_z7002.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(invalidWorld.status()).toBe(422);

      const mismatch = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7001_z7002.png',
        buffer: tileFixture('tile-1024.png'),
        x: '1',
        z: '2',
      });
      expect(mismatch.status()).toBe(422);
      expect((await mismatch.json()).error.message).toContain('一致');

      const search = await owner.context.get('/api/admin/tiles?world=overworld&q=x7001_z7002');
      expect(search.status()).toBe(200);
      expect((await search.json()).tiles).toHaveLength(0);
    } finally {
      await cleanupTiles(owner, 'overworld', 'x7001_z7002');
      await owner.context.dispose();
    }
  });

  test('upload, replace with ETag guard, overlay precedence and delete ordering work end to end', async () => {
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    const query = 'x7003_z7004';
    try {
      const created = await uploadTile(admin.context, admin.csrfToken, {
        name: 'x7003_z7004.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(created.status()).toBe(201);
      const createdBody = await created.json();
      expect(createdBody.result).toBe('created');
      expect(createdBody.tile).toMatchObject({
        world: 'overworld',
        layer: 'base',
        x: 7003,
        z: 7004,
        width: 1024,
        height: 1024,
      });
      expect(createdBody.tile).not.toHaveProperty('object_key');
      const tileId = createdBody.tile.id as string;
      const firstEtag = createdBody.tile.etag as string;

      const listed = await admin.context.get('/api/admin/tiles?world=overworld&q=x7003_z7004');
      expect(listed.status()).toBe(200);
      expect((await listed.json()).tiles).toHaveLength(1);
      let manifest = await admin.context.get('/api/map/tiles?world=overworld');
      let manifestTiles = (await manifest.json()).tiles as Array<{ id: string; layer?: string }>;
      expect(manifestTiles.find((tile) => tile.id === tileId)?.layer).toBe('base');

      const removedOldObject = await admin.context.get(`/media/tiles/${tileId}`, {
        headers: { 'if-none-match': `"${firstEtag}"` },
      });
      expect(removedOldObject.status()).toBe(304);

      const replaced = await uploadTile(admin.context, admin.csrfToken, {
        name: 'x7003_z7004.png',
        buffer: tileFixture('tile-1024-alt.png'),
        expectedEtag: firstEtag,
      });
      expect(replaced.status()).toBe(200);
      const replacedBody = await replaced.json();
      expect(replacedBody.result).toBe('replaced');
      const secondEtag = replacedBody.tile.etag as string;
      expect(secondEtag).not.toBe(firstEtag);

      const stale = await uploadTile(admin.context, admin.csrfToken, {
        name: 'x7003_z7004.png',
        buffer: tileFixture('tile-1024.png'),
        expectedEtag: firstEtag,
      });
      expect(stale.status()).toBe(409);
      expect((await stale.json()).error.code).toBe('conflict');

      const missingEtag = await uploadTile(admin.context, admin.csrfToken, {
        name: 'x7003_z7004.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(missingEtag.status()).toBe(409);

      const newMedia = await admin.context.get(`/media/tiles/${tileId}`, {
        headers: { 'if-none-match': `"${secondEtag}"` },
      });
      expect(newMedia.status()).toBe(304);
      const oldMedia = await admin.context.get(`/media/tiles/${tileId}`, {
        headers: { 'if-none-match': `"${firstEtag}"` },
      });
      expect(oldMedia.status()).toBe(200);

      const overlay = await uploadTile(admin.context, admin.csrfToken, {
        layer: 'overlay',
        name: 'x7003_z7004.png',
        buffer: tileFixture('tile-1024-alt.png'),
      });
      expect(overlay.status()).toBe(201);
      const overlayBody = await overlay.json();
      manifest = await admin.context.get('/api/map/tiles?world=overworld');
      manifestTiles = (await manifest.json()).tiles as Array<{ id: string; layer: string }>;
      expect(manifestTiles.find((tile) => tile.id === overlayBody.tile.id)?.layer).toBe('overlay');
      expect(manifestTiles.find((tile) => tile.id === tileId)).toBeUndefined();

      const baseBlocked = await admin.context.delete(`/api/admin/tiles/${tileId}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(baseBlocked.status()).toBe(409);
      expect((await baseBlocked.json()).error.message).toContain('覆盖层');

      const overlayDelete = await admin.context.delete(`/api/admin/tiles/${overlayBody.tile.id}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(overlayDelete.status()).toBe(200);
      const baseDelete = await admin.context.delete(`/api/admin/tiles/${tileId}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(baseDelete.status()).toBe(200);

      manifest = await admin.context.get('/api/map/tiles?world=overworld');
      manifestTiles = (await manifest.json()).tiles as Array<{ id: string }>;
      expect(manifestTiles.find((tile) => tile.id === tileId)).toBeUndefined();
      const emptyList = await admin.context.get('/api/admin/tiles?world=overworld&q=x7003_z7004');
      expect((await emptyList.json()).tiles).toHaveLength(0);
    } finally {
      await cleanupTiles(owner, 'overworld', query);
      await admin.context.dispose();
      await owner.context.dispose();
    }
  });

  test('concurrent creation at one coordinate creates one tile and rejects the other upload', async () => {
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    const query = 'x-7005_z-7006';
    try {
      const upload = (
        context: APIRequestContext,
        csrfToken: string,
        buffer: Buffer,
      ) =>
        uploadTile(context, csrfToken, {
          name: 'x-7005_z-7006.png',
          buffer,
        });
      const [left, right] = await Promise.all([
        upload(admin.context, admin.csrfToken, tileFixture('tile-1024.png')),
        upload(owner.context, owner.csrfToken, tileFixture('tile-1024-alt.png')),
      ]);
      const statuses = [left.status(), right.status()].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
      const winner = left.status() === 201 ? left : right;
      const winnerBody = await winner.json();
      expect(winnerBody.tile).toMatchObject({ x: -7005, z: -7006, layer: 'base' });

      const list = await owner.context.get(`/api/admin/tiles?world=overworld&q=${encodeURIComponent(query)}`);
      expect((await list.json()).tiles).toHaveLength(1);
    } finally {
      await cleanupTiles(owner, 'overworld', query);
      await admin.context.dispose();
      await owner.context.dispose();
    }
  });

  test('concurrent replacements using the same ETag allow exactly one write', async () => {
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    const query = 'x7007_z7008';
    try {
      const created = await uploadTile(admin.context, admin.csrfToken, {
        name: 'x7007_z7008.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(created.status()).toBe(201);
      const etag = (await created.json()).tile.etag as string;
      const [left, right] = await Promise.all([
        uploadTile(admin.context, admin.csrfToken, {
          name: 'x7007_z7008.png',
          buffer: tileFixture('tile-1024-alt.png'),
          expectedEtag: etag,
        }),
        uploadTile(owner.context, owner.csrfToken, {
          name: 'x7007_z7008.png',
          buffer: tileFixture('tile-1024.png'),
          expectedEtag: etag,
        }),
      ]);
      const statuses = [left.status(), right.status()].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      const winner = left.status() === 200 ? left : right;
      expect((await winner.json()).result).toBe('replaced');
      const list = await owner.context.get(`/api/admin/tiles?world=overworld&q=${query}`);
      expect((await list.json()).tiles).toHaveLength(1);
    } finally {
      await cleanupTiles(owner, 'overworld', query);
      await admin.context.dispose();
      await owner.context.dispose();
    }
  });

  test('replacing with identical bytes still advances the tile revision', async () => {
    const owner = await newSession('owner@test.local');
    const query = 'x7009_z7010';
    try {
      const created = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7009_z7010.png',
        buffer: tileFixture('tile-1024.png'),
      });
      expect(created.status()).toBe(201);
      const firstEtag = (await created.json()).tile.etag as string;
      const sameContent = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7009_z7010.png',
        buffer: tileFixture('tile-1024.png'),
        expectedEtag: firstEtag,
      });
      expect(sameContent.status()).toBe(200);
      const secondEtag = (await sameContent.json()).tile.etag as string;
      expect(secondEtag).not.toBe(firstEtag);
      const oldEtag = await uploadTile(owner.context, owner.csrfToken, {
        name: 'x7009_z7010.png',
        buffer: tileFixture('tile-1024.png'),
        expectedEtag: firstEtag,
      });
      expect(oldEtag.status()).toBe(409);
    } finally {
      await cleanupTiles(owner, 'overworld', query);
      await owner.context.dispose();
    }
  });
});
