import { expect, request as playwrightRequest, test } from '@playwright/test';
import { baseURL, newSession, writeHeaders } from '../helpers/api-session';

test.describe('Phase 6 user administration API', () => {
  test('guest and ordinary users cannot read users or change roles', async () => {
    const guest = await playwrightRequest.newContext({
      baseURL,
      extraHTTPHeaders: {
        accept: 'application/json',
        'cf-connecting-ip': `admin-guest-${process.pid}-${Date.now()}`,
      },
    });
    expect((await guest.get('/api/admin/users')).status()).toBe(401);
    expect(
      (
        await guest.patch('/api/admin/users/not-a-user', {
          data: { role: 'admin' },
        })
      ).status(),
    ).toBe(401);
    await guest.dispose();

    const user = await newSession('user@test.local');
    expect((await user.context.get('/api/admin/users')).status()).toBe(403);
    const denied = await user.context.patch('/api/admin/users/not-a-user', {
      headers: writeHeaders(user.csrfToken),
      data: { role: 'admin' },
    });
    expect(denied.status()).toBe(403);
    expect((await denied.json()).error.code).toBe('forbidden');
    await user.context.dispose();
  });

  test('owner updates roles, self changes and admin escalation are blocked, and ownership cannot be lost', async () => {
    const owner = await newSession('owner@test.local');
    const admin = await newSession('admin@test.local');
    const user = await newSession('user@test.local');
    const headers = writeHeaders(owner.csrfToken);
    try {
      const list = await owner.context.get('/api/admin/users');
      expect(list.status()).toBe(200);
      const users = (await list.json()).users as Array<{
        id: string;
        email: string;
        role: string;
        emailVerified: boolean;
      }>;
      expect(users.length).toBeGreaterThanOrEqual(3);
      expect(users[0]).not.toHaveProperty('password_hash');
      const ownerRow = users.find((entry) => entry.email === 'owner@test.local');
      const adminRow = users.find((entry) => entry.email === 'admin@test.local');
      const userRow = users.find((entry) => entry.email === 'user@test.local');
      expect(ownerRow?.role).toBe('owner');
      expect(adminRow?.role).toBe('admin');
      expect(userRow?.role).toBe('user');

      const ownRole = await owner.context.patch(`/api/admin/users/${ownerRow!.id}`, {
        headers,
        data: { role: 'admin' },
      });
      expect(ownRole.status()).toBe(403);
      expect((await ownRole.json()).error.message).toContain('自己');

      const missingCsrf = await owner.context.patch(`/api/admin/users/${userRow!.id}`, {
        data: { role: 'admin' },
      });
      expect(missingCsrf.status()).toBe(403);
      expect((await missingCsrf.json()).error.code).toBe('csrf');

      const invalidRole = await owner.context.patch(`/api/admin/users/${userRow!.id}`, {
        headers,
        data: { role: 'superuser' },
      });
      expect(invalidRole.status()).toBe(422);

      const notFound = await owner.context.patch('/api/admin/users/does-not-exist', {
        headers,
        data: { role: 'admin' },
      });
      expect(notFound.status()).toBe(404);

      expect((await admin.context.get('/api/admin/users')).status()).toBe(200);
      const ownerTarget = await admin.context.patch(`/api/admin/users/${ownerRow!.id}`, {
        headers: writeHeaders(admin.csrfToken),
        data: { role: 'admin' },
      });
      expect(ownerTarget.status()).toBe(403);
      const grantOwner = await admin.context.patch(`/api/admin/users/${userRow!.id}`, {
        headers: writeHeaders(admin.csrfToken),
        data: { role: 'owner' },
      });
      expect(grantOwner.status()).toBe(403);
      expect((await grantOwner.json()).error.message).toContain('owner');

      const promotedByAdmin = await admin.context.patch(`/api/admin/users/${userRow!.id}`, {
        headers: writeHeaders(admin.csrfToken),
        data: { role: 'admin' },
      });
      expect(promotedByAdmin.status()).toBe(200);
      expect((await promotedByAdmin.json()).user.role).toBe('admin');
      expect((await user.context.get('/api/admin/users')).status()).toBe(200);

      const adminTouchesAdmin = await admin.context.patch(`/api/admin/users/${userRow!.id}`, {
        headers: writeHeaders(admin.csrfToken),
        data: { role: 'user' },
      });
      expect(adminTouchesAdmin.status()).toBe(403);

      const restoredUser = await owner.context.patch(`/api/admin/users/${userRow!.id}`, {
        headers,
        data: { role: 'user' },
      });
      expect(restoredUser.status()).toBe(200);
      expect((await restoredUser.json()).user.role).toBe('user');
      expect((await user.context.get('/api/admin/users')).status()).toBe(403);

      const promotedOwner = await owner.context.patch(`/api/admin/users/${adminRow!.id}`, {
        headers,
        data: { role: 'owner' },
      });
      expect(promotedOwner.status()).toBe(200);
      expect((await promotedOwner.json()).user.role).toBe('owner');
      const demotedOwner = await owner.context.patch(`/api/admin/users/${adminRow!.id}`, {
        headers,
        data: { role: 'admin' },
      });
      expect(demotedOwner.status()).toBe(200);
      const adminMe = await admin.context.get('/api/auth/me');
      expect(adminMe.status()).toBe(200);
      expect((await adminMe.json()).user.role).toBe('admin');
    } finally {
      // Always restore the seeded roles, even if an assertion above fails.
      for (const [email, role] of [
        ['user@test.local', 'user'],
        ['admin@test.local', 'admin'],
      ] as const) {
        const list = await owner.context.get('/api/admin/users');
        if (list.status() === 200) {
          const users = (await list.json()).users as Array<{ id: string; email: string; role: string }>;
          const target = users.find((entry) => entry.email === email);
          if (target && target.role !== role) {
            await owner.context.patch(`/api/admin/users/${target.id}`, {
              headers,
              data: { role },
            });
          }
        }
      }
      await owner.context.dispose();
      await admin.context.dispose();
      await user.context.dispose();
    }
  });
});
