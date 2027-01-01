import { expect, test } from '@playwright/test';
import { newSession, writeHeaders } from '../helpers/api-session';

async function login(page: import('@playwright/test').Page, email: string, password = 'McMapTest123') {
  await page.goto('/account/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/account/);
}

test.describe('Phase 6 user management page', () => {
  test('guest is redirected and an ordinary user receives a server-side 403 page', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/account\/login\?redirect=%2Fadmin%2Fusers/);
    await login(page, 'user@test.local');
    const response = await page.goto('/admin/users');
    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: '用户管理仅对管理员与所有者开放' })).toBeVisible();
    await expect(page.locator('.admin-table')).toHaveCount(0);
  });

  test('owner sees the user table, cannot edit their own role, and can adjust an ordinary user via the UI', async ({ page }) => {
    const backup = await newSession('owner@test.local');
    try {
      await login(page, 'owner@test.local');
      const response = await page.goto('/admin/users');
      expect(response?.status()).toBe(200);
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
      await expect(page.locator('.admin-table tbody tr', { hasText: 'owner@test.local' })).toHaveCount(1);
      await expect(page.locator('.admin-table tbody tr', { hasText: 'admin@test.local' })).toHaveCount(1);
      await expect(page.locator('.admin-table tbody tr', { hasText: 'user@test.local' })).toHaveCount(1);
      const selfRow = page.locator('.admin-table tbody tr', { hasText: 'owner@test.local' });
      await expect(selfRow).toContainText('不能修改自己的角色');
      await expect(selfRow.locator('form')).toHaveCount(0);

      const userRow = page.locator('.admin-table tbody tr', { hasText: 'user@test.local' });
      await userRow.locator('select[name="role"]').selectOption('admin');
      await userRow.getByRole('button', { name: '保存' }).click();
      await expect(page.locator('.form-notice')).toContainText('用户角色已更新');
      await expect(userRow.locator('.role-pill')).toHaveText('管理员');

      await userRow.locator('select[name="role"]').selectOption('user');
      await userRow.getByRole('button', { name: '保存' }).click();
      await expect(userRow.locator('.role-pill')).toHaveText('玩家');
    } finally {
      const list = await backup.context.get('/api/admin/users');
      if (list.status() === 200) {
        const users = (await list.json()).users as Array<{ id: string; email: string; role: string }>;
        const target = users.find((entry) => entry.email === 'user@test.local');
        if (target && target.role !== 'user') {
          await backup.context.patch(`/api/admin/users/${target.id}`, {
            headers: writeHeaders(backup.csrfToken),
            data: { role: 'user' },
          });
        }
      }
      await backup.context.dispose();
    }
  });
});
