import { expect, test } from '@playwright/test';
import { newSession, writeHeaders } from '../helpers/api-session';

interface SiteSettingsResponse {
  name: string;
  eyebrow: string;
  tagline: string;
  description: string;
  server: {
    address: string;
    version: string;
    joinUrl: string;
    addresses: Array<{ region: string; host: string; note?: string }>;
    mods: Array<{ name: string; url: string }>;
  };
  community: { qqGroupNumber: string; qqGroupJoinUrl: string };
}

function fieldsFrom(settings: SiteSettingsResponse) {
  return {
    name: settings.name,
    eyebrow: settings.eyebrow,
    tagline: settings.tagline,
    description: settings.description,
    serverAddress: settings.server.address,
    serverVersion: settings.server.version,
    serverJoinUrl: settings.server.joinUrl,
    addresses: settings.server.addresses
      .map((node) => [node.region, node.host, ...(node.note ? [node.note] : [])].join('|'))
      .join('\n'),
    mods: settings.server.mods.map((mod) => `${mod.name}|${mod.url}`).join('\n'),
    qqGroupNumber: settings.community.qqGroupNumber,
    qqGroupJoinUrl: settings.community.qqGroupJoinUrl,
  };
}

test.describe('OPT-04 site settings admin', () => {
  test('settings require a manager and owner edits are reflected on public pages', async ({ page }) => {
    const owner = await newSession('owner@test.local');
    const ordinary = await newSession('user@test.local');
    let original: SiteSettingsResponse | null = null;
    try {
      expect((await ordinary.context.get('/api/admin/settings')).status()).toBe(403);
      const current = await owner.context.get('/api/admin/settings');
      expect(current.status()).toBe(200);
      original = (await current.json()).settings as SiteSettingsResponse;

      const stamp = Date.now();
      const nextTagline = `E2E 站点配置 ${stamp}`;
      const nextVersion = `E2E-${stamp}`;

      await page.goto('/admin/settings');
      await expect(page).toHaveURL(/\/account\/login\?redirect=/);
      await page.getByLabel('邮箱').fill('owner@test.local');
      await page.getByLabel('密码').fill('McMapTest123');
      await page.getByRole('button', { name: '登录' }).click();
      await expect(page).toHaveURL(/\/admin\/settings$/);
      const response = await page.goto('/admin/settings');
      expect(response?.status()).toBe(200);
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
      await expect(page.getByRole('heading', { level: 1, name: '站点配置' })).toBeVisible();

      await page.locator('#settings-tagline').fill(nextTagline);
      await page.locator('#settings-server-version').fill(nextVersion);
      await page.getByRole('button', { name: '保存配置' }).click();
      await expect(page).toHaveURL(/\/admin\/settings\?saved=1$/);
      await expect(page.locator('.form-notice')).toContainText('站点配置已保存');

      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(nextTagline);
      await page.goto('/about');
      await expect(page.locator('.about-info-list')).toContainText(nextVersion);

      const invalid = await owner.context.post('/api/admin/settings', {
        headers: writeHeaders(owner.csrfToken),
        data: { ...fieldsFrom(original), qqGroupNumber: 'abc' },
      });
      expect(invalid.status()).toBe(422);
    } finally {
      if (original) {
        const restore = await owner.context.post('/api/admin/settings', {
          headers: writeHeaders(owner.csrfToken),
          data: fieldsFrom(original),
        });
        expect(restore.status()).toBe(200);
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(original.tagline);
      }
      await ordinary.context.dispose();
      await owner.context.dispose();
    }
  });
});
