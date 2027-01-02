import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  baseURL,
  fixture,
  newSession,
  testPassword,
  writeHeaders,
} from '../helpers/api-session';

async function loginUi(page: Page, email: string, next: string): Promise<void> {
  await page.goto(`/account/login?redirect=${encodeURIComponent(next)}`);
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(testPassword);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(new URL(next, baseURL).toString());
}

async function deletePageIfExists(context: APIRequestContext, csrfToken: string, slug: string) {
  const response = await context.get(`/api/wiki/pages/${slug}`);
  if (!response.ok()) return;
  const version = (await response.json()).page.version as number;
  await context.delete(`/api/wiki/pages/${slug}?version=${version}`, {
    headers: writeHeaders(csrfToken),
  });
}

test.describe('Phase 5 Wiki reader and CMS pages', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  test('reader exposes six sections and thirty pages, breadcrumbs, search, 404, zero JS and a usable mobile directory', async ({ page }) => {
    const response = await page.goto('/wiki');
    expect(response?.status()).toBe(200);
    await expect(page.locator('.wiki-section-card')).toHaveCount(6);
    await expect(page.locator('.wiki-section-card li')).toHaveCount(30);
    await expect(page.locator('.wiki-home-meta')).toContainText('栏目 6');
    await expect(page.locator('.wiki-home-meta')).toContainText('页面 30');
    await expect(page.locator('.wiki-home-note')).toContainText('DEMO');
    const homeHtml = await (await page.request.get(`${baseURL}/wiki`)).text();
    expect(homeHtml).not.toMatch(/<script\b/i);

    await page.goto('/wiki/start', { waitUntil: 'networkidle' });
    await expect(page.locator('.wiki-article h1')).toHaveText('新手线总览');
    await expect(page.locator('.wiki-breadcrumb')).toContainText('Wiki');
    await expect(page.locator('.wiki-breadcrumb')).toContainText('新手线');
    await expect(page.locator('.wiki-sidebar .wiki-tree-link')).toHaveCount(30);
    await expect(page.locator('.wiki-sidebar .wiki-tree-link[aria-current="page"]')).toContainText('新手线总览');
    await expect(page.locator('.wiki-detail-tags')).toContainText('DEMO');
    await expect(page.locator('.markdown-body h2')).toContainText('从这里开始');
    expect(await page.locator('script').count()).toBe(0);

    await page.goto('/wiki/search?q=铁农场', { waitUntil: 'networkidle' });
    await expect(page.locator('.community-summary')).toContainText('铁农场');
    await expect(page.locator('.wiki-result-card').first()).toBeVisible();
    await expect(page.getByRole('region', { name: '页面搜索结果' })).toContainText('铁农场');
    await expect(page.getByRole('region', { name: '设施搜索结果' })).toContainText('F02');

    const missing = await page.goto('/wiki/not-a-real-page');
    expect(missing?.status()).toBe(404);
    await expect(page.locator('h1')).toContainText('没有找到');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/wiki/start', { waitUntil: 'networkidle' });
    await expect(page.locator('.wiki-sidebar')).toBeHidden();
    await expect(page.locator('.wiki-mobile-nav')).toBeVisible();
    await page.locator('.wiki-mobile-nav > summary').click();
    const mobileFacilities = page.locator('.wiki-mobile-nav details.wiki-tree-section', { hasText: '设施手册' });
    await mobileFacilities.locator('summary').click();
    await expect(page.locator('.wiki-mobile-nav').getByRole('link', { name: /设施总表/ })).toBeVisible();
    await expect(page.locator('.wiki-mobile-nav .wiki-tree-link')).toHaveCount(30);
  });

  test('facility table filters by URL and keyword, and distribution map markers link to pages with a route back', async ({ page }) => {
    await page.goto('/wiki/facilities', { waitUntil: 'networkidle' });
    await expect(page.locator('.facility-table tbody tr')).toHaveCount(7);
    await expect(page.locator('.facility-marker')).toHaveCount(7);
    await expect(page.locator('.facility-marker[href="/wiki/facilities-iron-farm"]')).toHaveCount(1);

    await page.locator('#facility-q').fill('铁');
    await page.locator('#facility-status').selectOption('all');
    await Promise.all([
      page.waitForURL(/\/wiki\/facilities\?q=/),
      page.getByRole('button', { name: '筛选' }).click(),
    ]);
    await expect(page.locator('.facility-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.facility-table tbody')).toContainText('铁农场');

    await page.goto('/wiki/facilities?status=wip', { waitUntil: 'networkidle' });
    await expect(page.locator('.facility-table tbody tr')).toHaveCount(2);
    await expect(page.locator('.facility-table tbody')).toContainText('建设中');

    await page.locator('.facility-marker', { hasText: 'F02' }).click();
    await expect(page).toHaveURL(/\/wiki\/facilities-iron-farm$/);
    await expect(page.locator('.wiki-article h1')).toHaveText('铁农场');
    await expect(page.locator('.wiki-facility-callout')).toContainText('F02');
    await page.getByRole('link', { name: '回到设施分布图 →' }).click();
    await expect(page).toHaveURL(/\/wiki\/facilities#facility-map$/);
    await expect(page.locator('#facility-map')).toBeVisible();
  });

  test('admin CMS is noindex, guest is redirected, preview escapes HTML, and UI create, image upload/delete and public view work', async ({ page }) => {
    const api = await newSession('admin@test.local');
    const slug = `ui-wiki-${Date.now()}`;
    const title = 'UI Wiki <script>alert(1)</script>';
    const body = '## 预览标题\n\n<script>alert(1)</script>\n\n[坏链接](javascript:alert(1))\n\n正常正文。';
    try {
      await page.goto('/wiki/edit');
      await expect(page).toHaveURL(/\/account\/login\?redirect=/);

      await loginUi(page, 'admin@test.local', '/wiki/edit');
      const cmsResponse = await page.goto('/wiki/edit', { waitUntil: 'networkidle' });
      expect(cmsResponse?.status()).toBe(200);
      await expect(page.locator('.wiki-nav-form')).toHaveCount(7);
      await expect(page.locator('.wiki-admin-page-section li a')).toHaveCount(30);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
      expect(cmsResponse?.headers()['x-robots-tag']).toContain('noindex');

      await page.goto('/wiki/edit/new', { waitUntil: 'networkidle' });
      const toolbarButtons = page.locator('.md-editor-toolbar button');
      await expect(toolbarButtons).toHaveCount(21);
      expect(
        await toolbarButtons.evaluateAll((buttons) =>
          buttons.every(
            (button) =>
              (button.textContent ?? '').trim() === '' &&
              Boolean(button.querySelector('svg.md-icon')) &&
              Boolean(button.getAttribute('aria-label')),
          ),
        ),
      ).toBe(true);
      await page.locator('#wiki-section').selectOption('start');
      await page.locator('#wiki-slug').fill(slug);
      await page.locator('#wiki-title').fill(title);
      await page.locator('#wiki-nav-label').fill('UI Wiki 页面');
      await page.locator('#wiki-nav-short').fill('UI');
      const bodyInput = page.locator('#wiki-body');
      await bodyInput.fill('粗体');
      await bodyInput.selectText();
      await page.locator('[data-md-action="bold"]').click();
      await expect(bodyInput).toHaveValue('**粗体**');
      await bodyInput.fill('文档');
      await bodyInput.selectText();
      await page.locator('[data-md-action="link"]').click();
      await expect(bodyInput).toHaveValue('[文档](https://)');
      await bodyInput.fill('标题');
      await page.locator('[data-md-action="h2"]').click();
      await expect(bodyInput).toHaveValue('## 标题');
      await page.locator('#wiki-body').fill(body);

      await expect(page.locator('[data-md-count]')).toHaveText(String(body.length));
      expect(await page.locator('[data-md-lines]').evaluate((element) => element.textContent)).toBe(
        '1\n2\n3\n4\n5\n6\n7',
      );
      const preview = page.locator('[data-wiki-preview]');
      await expect(preview).toBeVisible();
      await expect(preview.locator('h2')).toHaveText('预览标题');
      await expect(preview).toContainText('<script>alert(1)</script>');
      await expect(preview.locator('script')).toHaveCount(0);
      await expect(preview.locator('a[href^="javascript:"]')).toHaveCount(0);

      await page.locator('[data-md-view="preview"]').click();
      await expect(page.locator('[data-md-editor]')).toHaveAttribute('data-view', 'preview');
      await expect(page.locator('.md-editor-source')).toBeHidden();
      await page.locator('[data-md-view="split"]').click();
      await expect(page.locator('.md-editor-source')).toBeVisible();
      await page.locator('[data-md-fullscreen]').click();
      await expect(page.locator('[data-md-editor]')).toHaveClass(/is-fullscreen/);
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-md-editor]')).not.toHaveClass(/is-fullscreen/);
      await page.locator('[data-md-help-toggle]').click();
      await expect(page.locator('[data-md-help]')).toBeVisible();
      await page.locator('[data-md-help-toggle]').click();
      await expect(page.locator('[data-md-help]')).toBeHidden();
      await expect(page.locator('[data-md-scroll-sync]')).toContainText('禁用滚动同步');
      await page.locator('[data-md-scroll-sync]').click();
      await expect(page.locator('[data-md-scroll-sync]')).toContainText('启用滚动同步');
      await page.locator('[data-md-scroll-sync]').click();

      await Promise.all([
        page.waitForURL(new RegExp(`/wiki/edit/${slug}\\?created=1$`)),
        page.getByRole('button', { name: '创建页面' }).click(),
      ]);
      await expect(page.locator('.form-notice')).toContainText('页面已创建');

      const uploadForm = page.locator('.wiki-image-upload-form');
      await page.locator('#wiki-image-file').setInputFiles({
        name: 'wiki-sample.png',
        mimeType: 'image/png',
        buffer: fixture('sample.png'),
      });
      await Promise.all([
        page.waitForURL(new RegExp(`/wiki/edit/${slug}\\?image=uploaded$`)),
        uploadForm.getByRole('button', { name: '上传配图' }).click(),
      ]);
      const imageItem = page.locator('.wiki-image-item', { hasText: 'wiki-sample.png' });
      await expect(imageItem).toHaveCount(1);
      await expect(imageItem.locator('img')).toBeVisible();
      await expect(imageItem).toContainText('/media/wiki/');

      page.once('dialog', (dialog) => {
        void dialog.accept();
      });
      await Promise.all([
        page.waitForURL(new RegExp(`/wiki/edit/${slug}\\?image=deleted$`)),
        imageItem.getByRole('button', { name: '删除图片' }).click(),
      ]);
      await expect(page.locator('.wiki-image-item', { hasText: 'wiki-sample.png' })).toHaveCount(0);

      await page.getByRole('link', { name: '查看公开页面' }).click();
      await expect(page).toHaveURL(new RegExp(`/wiki/${slug}$`));
      await expect(page.locator('.wiki-article h1')).toHaveText(title);
      await expect(page.locator('.markdown-body')).toContainText('<script>alert(1)</script>');
      await expect(page.locator('.markdown-body script')).toHaveCount(0);
      await expect(page.locator('.markdown-body a[href^="javascript:"]')).toHaveCount(0);
      expect(await page.locator('script').count()).toBe(0);
    } finally {
      await deletePageIfExists(api.context, api.csrfToken, slug);
      await api.context.dispose();
    }
  });
});
