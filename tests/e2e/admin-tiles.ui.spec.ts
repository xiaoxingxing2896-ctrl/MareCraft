import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { newSession, writeHeaders } from '../helpers/api-session';

function tileFixture(name: 'tile-1024.png' | 'tile-1024-alt.png' | 'tile-512.png'): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

async function login(page: Page, email: string) {
  await page.goto('/account/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill('McMapTest123');
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/account$/);
}

async function cleanupTiles(
  owner: { context: APIRequestContext; csrfToken: string },
  query: string,
) {
  const response = await owner.context.get(
    `/api/admin/tiles?world=overworld&q=${encodeURIComponent(query)}`,
  );
  if (response.status() !== 200) return;
  const tiles = (await response.json()).tiles as Array<{ id: string; layer: string }>;
  for (const layer of ['overlay', 'base']) {
    for (const tile of tiles.filter((entry) => entry.layer === layer)) {
      await owner.context.delete(`/api/admin/tiles/${tile.id}`, {
        headers: writeHeaders(owner.csrfToken),
      });
    }
  }
}

test.describe('Phase 6 tile management page', () => {
  test('guest is redirected and an ordinary user receives a server-side 403 page', async ({ page }) => {
    await page.goto('/admin/tiles');
    await expect(page).toHaveURL(/\/account\/login\?redirect=%2Fadmin%2Ftiles/);
    await login(page, 'user@test.local');
    const response = await page.goto('/admin/tiles');
    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: '瓦片管理仅对管理员与所有者开放' })).toBeVisible();
    await expect(page.locator('#tile-upload-form')).toHaveCount(0);
  });

  test('owner sees local previews and errors, uploads, replaces, searches, uploads an overlay and confirms deletes', async ({ page }) => {
    const owner = await newSession('owner@test.local');
    const x = 720000 + Math.floor(Math.random() * 100000);
    const z = 730000 + Math.floor(Math.random() * 100000);
    const filename = `x${x}_z${z}.png`;
    const query = `x${x}_z${z}`;
    try {
      await login(page, 'owner@test.local');
      const response = await page.goto('/admin/tiles?world=overworld');
      expect(response?.status()).toBe(200);
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('.tile-world-tab')).toHaveCount(3);
      await expect(page.locator('#tile-upload-form')).toBeVisible();

      const fileInput = page.locator('#tile-file');
      const submit = page.locator('[data-tile-submit]');
      const preview = page.locator('[data-tile-preview]');
      const localError = page.locator('[data-tile-local-error]');

      await fileInput.setInputFiles({
        name: 'bad-name.png',
        mimeType: 'image/png',
        buffer: tileFixture('tile-1024.png'),
      });
      await expect(localError).toBeVisible();
      await expect(localError).toContainText('文件名');
      await expect(submit).toBeDisabled();

      await fileInput.setInputFiles({
        name: filename,
        mimeType: 'image/png',
        buffer: tileFixture('tile-512.png'),
      });
      await expect(preview).toBeVisible();
      await expect(page.locator('[data-tile-preview-dimensions]')).toContainText('512 × 512');
      await expect(localError).toContainText('1024×1024');
      await expect(submit).toBeDisabled();

      await fileInput.setInputFiles({
        name: filename,
        mimeType: 'image/png',
        buffer: tileFixture('tile-1024.png'),
      });
      await expect(localError).toBeHidden();
      await expect(page.locator('[data-tile-preview-coords]')).toContainText(`x ${x} / z ${z}`);
      await expect(page.locator('[data-tile-preview-dimensions]')).toContainText('1024 × 1024');
      await expect(page.locator('[data-tile-preview-action]')).toHaveText('将新增瓦片');
      await expect(submit).toBeEnabled();
      await Promise.all([
        page.waitForURL(/result=created/),
        submit.click(),
      ]);
      await expect(page.locator('.form-notice:not(.tile-local-notice)')).toContainText('瓦片已新增');
      const baseRow = page.locator('.tile-table tbody tr', { hasText: filename });
      await expect(baseRow).toHaveCount(1);
      const firstEtag = (await baseRow.locator('.tile-etag').textContent()) ?? '';

      await page.locator('#tile-search').fill(query);
      await Promise.all([
        page.waitForURL((url) => url.searchParams.get('q') === query),
        page.getByRole('button', { name: '搜索' }).click(),
      ]);
      await expect(page.locator('.tile-table tbody tr')).toHaveCount(1);
      await Promise.all([
        page.waitForURL((url) => !url.searchParams.has('q')),
        page.getByRole('link', { name: '清除' }).click(),
      ]);

      await fileInput.setInputFiles({
        name: filename,
        mimeType: 'image/png',
        buffer: tileFixture('tile-1024-alt.png'),
      });
      await expect(page.locator('[data-tile-preview-action]')).toContainText('将替换已有同层瓦片');
      await expect(submit).toHaveText('替换瓦片');
      await Promise.all([
        page.waitForURL(/result=replaced/),
        submit.click(),
      ]);
      await expect(page.locator('.form-notice:not(.tile-local-notice)')).toContainText('瓦片已替换');
      const secondEtag = (await baseRow.locator('.tile-etag').textContent()) ?? '';
      expect(secondEtag).not.toBe(firstEtag);

      await page.locator('#tile-layer').selectOption('overlay');
      await fileInput.setInputFiles({
        name: filename,
        mimeType: 'image/png',
        buffer: tileFixture('tile-1024-alt.png'),
      });
      await expect(page.locator('[data-tile-preview-action]')).toHaveText('将新增瓦片');
      await expect(submit).toHaveText('上传瓦片');
      await Promise.all([
        page.waitForURL(/result=created/),
        submit.click(),
      ]);
      await expect(page.locator('tr[data-tile-layer-value="base"]', { hasText: filename })).toHaveCount(1);
      await expect(page.locator('tr[data-tile-layer-value="overlay"]', { hasText: filename })).toHaveCount(1);
      const baseDelete = page
        .locator('tr[data-tile-layer-value="base"]', { hasText: filename })
        .locator('.tile-delete-button');
      await expect(baseDelete).toBeDisabled();
      await expect(page.locator('tr[data-tile-layer-value="base"]', { hasText: filename })).toContainText('先删覆盖层');

      const overlayDelete = page
        .locator('tr[data-tile-layer-value="overlay"]', { hasText: filename })
        .locator('.tile-delete-button');
      page.once('dialog', (dialog) => {
        void dialog.dismiss();
      });
      await overlayDelete.click();
      await expect(page.locator('tr[data-tile-layer-value="overlay"]', { hasText: filename })).toHaveCount(1);

      page.once('dialog', (dialog) => {
        void dialog.accept();
      });
      await Promise.all([
        page.waitForURL(/result=deleted/),
        overlayDelete.click(),
      ]);
      await expect(page.locator('tr[data-tile-layer-value="overlay"]', { hasText: filename })).toHaveCount(0);
      await expect(page.locator('tr[data-tile-layer-value="base"]', { hasText: filename })).toHaveCount(1);
      await expect(baseDelete).toBeEnabled();

      page.once('dialog', (dialog) => {
        void dialog.accept();
      });
      await Promise.all([
        page.waitForURL(/result=deleted/),
        baseDelete.click(),
      ]);
      await expect(page.locator('.tile-table tbody tr', { hasText: filename })).toHaveCount(0);
    } finally {
      await cleanupTiles(owner, query);
      await owner.context.dispose();
    }
  });
});
