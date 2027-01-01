import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  baseURL,
  fixture,
  newSession,
  testPassword,
  writeHeaders,
} from '../helpers/api-session';

type PhotoPayload = { name: string; mimeType: string; buffer: Buffer };

async function createPostApi(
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

async function appendPhotoApi(
  context: APIRequestContext,
  csrfToken: string,
  postId: string,
  photo: PhotoPayload,
) {
  return context.post(`/api/posts/${postId}/photos`, {
    headers: writeHeaders(csrfToken),
    multipart: { photos: photo },
  });
}

async function cleanupPosts(
  context: APIRequestContext,
  csrfToken: string,
  ids: string[],
): Promise<void> {
  for (const id of ids) {
    await context.delete(`/api/posts/${id}`, { headers: writeHeaders(csrfToken) });
  }
}

async function loginUi(page: Page, email: string, next: string): Promise<void> {
  await page.goto(`/account/login?redirect=${encodeURIComponent(next)}`);
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(testPassword);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(new URL(next, baseURL).toString());
}

test.describe('Phase 4 community pages', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('guest feed is newest-first, server-paginated, zero-JS on the list page and escapes stored HTML', async ({ page }) => {
    const api = await newSession('user@test.local');
    const ids: string[] = [];
    const stamp = Date.now();
    let alertFired = false;
    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'alert') alertFired = true;
      await dialog.dismiss();
    });
    try {
      for (let index = 0; index < 6; index += 1) {
        const created = await createPostApi(api.context, api.csrfToken, {
          title: `E2E 分页 ${stamp} #${index}`,
          body: `分页正文 ${index}`,
        });
        expect(created.status()).toBe(201);
        ids.push((await created.json()).post.id);
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
      const xssTitle = `<script>alert('feed')</script> E2E 分页 ${stamp} #6`;
      const xssBody = `<img src=x onerror="alert('feed')">\n最新一条`;
      const newest = await createPostApi(api.context, api.csrfToken, { title: xssTitle, body: xssBody });
      expect(newest.status()).toBe(201);
      ids.push((await newest.json()).post.id);

      const response = await page.goto('/history');
      expect(response?.status()).toBe(200);
      await expect(page.locator('.post-card')).toHaveCount(6);
      await expect(page.locator('.community-summary')).toContainText(`共 ${ids.length} 篇记录`);
      await expect(page.locator('.post-card').first().locator('h2')).toContainText("<script>alert('feed')</script>");
      await expect(page.locator('.post-card h2', { hasText: `E2E 分页 ${stamp} #0` })).toHaveCount(0);
      const firstPageHtml = await (await page.request.get(`${baseURL}/history`)).text();
      expect(firstPageHtml).not.toMatch(/<script\b/i);

      await page.getByRole('link', { name: '下一页 →' }).click();
      await expect(page).toHaveURL(/\/history\?page=2$/);
      await expect(page.locator('.post-card h2', { hasText: `E2E 分页 ${stamp} #0` })).toBeVisible();
      await expect(page.locator('.community-summary')).toContainText('第 2 / 2 页');
      expect(alertFired).toBe(false);

      await page.goto(`/history/${ids[6]}`);
      await expect(page.locator('.post-detail h1')).toHaveText(xssTitle);
      await expect(page.locator('.post-body')).toContainText(xssBody.split('\n')[0]);
      await expect(page.locator('main img[src="x"]')).toHaveCount(0);
      const detailHtml = await (await page.request.get(`${baseURL}/history/${ids[6]}`)).text();
      expect(detailHtml).toContain('&lt;script&gt;');
      expect(detailHtml).not.toContain('<script>alert(');
      expect(detailHtml).not.toContain('<img src=x onerror=');
      expect(alertFired).toBe(false);
    } finally {
      await cleanupPosts(api.context, api.csrfToken, ids);
      await api.context.dispose();
    }
  });

  test('upload failure keeps the form values and file, then a valid create, XSS-safe detail and lightbox open/close work', async ({ page }) => {
    const api = await newSession('user@test.local');
    const ids: string[] = [];
    const title = `UI 上传 <script>alert('ui')</script> ${Date.now()}`;
    const body = `<img src=x onerror="alert('ui')">\n第二行正文`;
    let alertFired = false;
    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'alert') alertFired = true;
      await dialog.dismiss();
    });
    try {
      await loginUi(page, 'user@test.local', '/history/new');
      await expect(page.getByRole('heading', { name: '留下这一笔。' })).toBeVisible();
      await page.locator('#post-title').fill(title);
      await page.locator('#post-body').fill(body);
      await page.locator('#post-photos').setInputFiles({
        name: 'fake.png',
        mimeType: 'image/png',
        buffer: Buffer.from('not an image'),
      });
      await expect(page.locator('[data-photo-preview]')).toBeVisible();
      await expect(page.locator('[data-photo-preview]')).toContainText('fake.png');
      await expect(page.locator('[data-photo-status]')).toContainText('已选择 1 张图片');

      await page.locator('#post-create-form button[type="submit"]').click();
      await expect(page.locator('#post-create-form [data-form-error]')).toBeVisible();
      await expect(page.locator('#post-create-form [data-form-error]')).toContainText('只接受真实的 PNG');
      await expect(page.locator('#post-title')).toHaveValue(title);
      await expect(page.locator('#post-body')).toHaveValue(body);
      await expect(page.locator('[data-photo-preview]')).toBeVisible();
      expect(await page.locator('#post-photos').evaluate((input) => (input as HTMLInputElement).files?.length ?? 0)).toBe(1);
      await expect(page.locator('#post-create-form button[type="submit"]')).toBeEnabled();

      await page.locator('#post-photos').setInputFiles({
        name: 'sample.png',
        mimeType: 'image/png',
        buffer: fixture('sample.png'),
      });
      await expect(page.locator('[data-photo-preview]')).toContainText('sample.png');
      await Promise.all([
        page.waitForURL(/\/history\/[0-9a-f-]{36}$/),
        page.locator('#post-create-form button[type="submit"]').click(),
      ]);
      const id = page.url().split('/').pop() ?? '';
      ids.push(id);
      await expect(page.locator('.post-detail h1')).toHaveText(title);
      await expect(page.locator('.post-body')).toContainText(`<img src=x onerror="alert('ui')">`);
      await expect(page.locator('main img[src="x"]')).toHaveCount(0);
      await expect(page.locator('.post-gallery .gallery-item')).toHaveCount(1);
      await expect(page.locator('.gallery-item img')).toBeVisible();
      expect(alertFired).toBe(false);

      await page.locator('.gallery-item').click();
      await expect(page.locator('#lightbox')).toBeVisible();
      await expect(page.locator('#lightbox-caption')).toContainText('1 / 1');
      await expect(page.locator('#lightbox-image')).toHaveAttribute('src', /\/media\/posts\//);
      await page.locator('#lightbox-close').click();
      await expect(page.locator('#lightbox')).toBeHidden();
    } finally {
      await cleanupPosts(api.context, api.csrfToken, ids);
      await api.context.dispose();
    }
  });

  test('author edits text, appends a photo, switches lightbox images, deletes a photo and deletes the post with cascade cleanup', async ({ page }) => {
    const api = await newSession('user@test.local');
    const ids: string[] = [];
    const title = `E2E 编辑与删图 ${Date.now()}`;
    const body = '编辑前的正文\n第二行';
    page.on('dialog', (dialog) => {
      void dialog.accept();
    });
    try {
      const created = await createPostApi(api.context, api.csrfToken, { title, body }, {
        name: 'first.png',
        mimeType: 'image/png',
        buffer: fixture('sample.png'),
      });
      expect(created.status()).toBe(201);
      const createdBody = await created.json();
      const postId = createdBody.post.id;
      ids.push(postId);
      const firstPhotoUrl = createdBody.photos[0].url;

      await loginUi(page, 'user@test.local', `/history/${postId}/edit`);
      await expect(page.getByRole('heading', { name: '编辑建设记录' })).toBeVisible();
      await page.locator('#post-title').fill(`${title} 已编辑`);
      await page.locator('#post-body').fill('编辑后的正文\n保留换行');
      await Promise.all([
        page.waitForURL(/\/history\/[0-9a-f-]+\?saved=1$/),
        page.locator('#post-edit-form button[type="submit"]').click(),
      ]);
      await expect(page.locator('.form-notice')).toContainText('记录已保存');
      await expect(page.locator('.post-detail h1')).toHaveText(`${title} 已编辑`);
      await expect(page.locator('.post-body')).toContainText('编辑后的正文');

      await page.getByRole('link', { name: '编辑或管理图片' }).click();
      await expect(page).toHaveURL(new RegExp(`/history/${postId}/edit$`));
      await page.waitForLoadState('networkidle');
      await page.locator('#post-photos').setInputFiles({
        name: 'second.jpg',
        mimeType: 'image/jpeg',
        buffer: fixture('sample.jpg'),
      });
      await expect(page.locator('[data-photo-preview]')).toContainText('second.jpg');
      await Promise.all([
        page.waitForURL(/\/history\/[0-9a-f-]+\/edit\?photos=added$/),
        page.locator('#post-photo-form button[type="submit"]').click(),
      ]);
      await expect(page.locator('.form-notice')).toContainText('图片已追加');
      await expect(page.locator('.edit-photo')).toHaveCount(2);
      const photoUrls = await page.locator('.edit-photo img').evaluateAll((images) =>
        images.map((image) => image.getAttribute('src') ?? ''),
      );
      expect(photoUrls).toHaveLength(2);
      expect(photoUrls[0]).toBe(firstPhotoUrl);

      await page.getByRole('link', { name: '← 返回记录' }).click();
      await expect(page.locator('.post-gallery .gallery-item')).toHaveCount(2);
      await page.locator('.gallery-item').first().click();
      await expect(page.locator('#lightbox-caption')).toContainText('1 / 2');
      await page.locator('#lightbox-next').click();
      await expect(page.locator('#lightbox-caption')).toContainText('2 / 2');
      await page.locator('#lightbox-prev').click();
      await expect(page.locator('#lightbox-caption')).toContainText('1 / 2');
      await page.keyboard.press('Escape');
      await expect(page.locator('#lightbox')).toBeHidden();

      await page.getByRole('link', { name: '编辑或管理图片' }).click();
      await expect(page).toHaveURL(new RegExp(`/history/${postId}/edit$`));
      await page.waitForLoadState('networkidle');
      await Promise.all([
        page.waitForURL(/\/history\/[0-9a-f-]+\/edit\?photo=deleted$/),
        page.locator('.edit-photo-delete button').first().click(),
      ]);
      await expect(page.locator('.form-notice')).toContainText('图片已删除');
      await expect(page.locator('.edit-photo')).toHaveCount(1);
      expect((await page.request.get(`${baseURL}${photoUrls[0]}`)).status()).toBe(404);
      await page.waitForLoadState('networkidle');

      await Promise.all([
        page.waitForURL(/\/history$/),
        page.locator('#post-delete-form button[type="submit"]').click(),
      ]);
      await expect(page.locator('.post-card h2', { hasText: `${title} 已编辑` })).toHaveCount(0);
      expect((await page.request.get(`${baseURL}${photoUrls[1]}`)).status()).toBe(404);
      expect((await page.request.get(`${baseURL}/api/posts/${postId}`)).status()).toBe(404);
      ids.splice(ids.indexOf(postId), 1);
    } finally {
      await cleanupPosts(api.context, api.csrfToken, ids);
      await api.context.dispose();
    }
  });

  test('narrow-screen lightbox opens, switches photos and closes with visible controls', async ({ page }) => {
    const api = await newSession('user@test.local');
    const ids: string[] = [];
    try {
      const created = await createPostApi(api.context, api.csrfToken, {
        title: `E2E 移动灯箱 ${Date.now()}`,
        body: '两张图片用于移动端灯箱',
      }, {
        name: 'one.png',
        mimeType: 'image/png',
        buffer: fixture('sample.png'),
      });
      expect(created.status()).toBe(201);
      const body = await created.json();
      const postId = body.post.id;
      ids.push(postId);
      const appended = await appendPhotoApi(api.context, api.csrfToken, postId, {
        name: 'two.webp',
        mimeType: 'image/webp',
        buffer: fixture('sample.webp'),
      });
      expect(appended.status()).toBe(201);

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/history/${postId}`);
      await expect(page.locator('.post-gallery .gallery-item')).toHaveCount(2);
      await page.locator('.gallery-item').first().click();
      await expect(page.locator('#lightbox')).toBeVisible();
      const box = await page.locator('#lightbox').boundingBox();
      expect(box).toBeTruthy();
      expect(box!.width).toBeLessThanOrEqual(390);
      await expect(page.locator('#lightbox-caption')).toContainText('1 / 2');
      await page.locator('#lightbox-next').click();
      await expect(page.locator('#lightbox-caption')).toContainText('2 / 2');
      await expect(page.locator('#lightbox-image')).toHaveAttribute('src', /\/media\/posts\//);
      await page.locator('#lightbox-close').click();
      await expect(page.locator('#lightbox')).toBeHidden();
    } finally {
      await cleanupPosts(api.context, api.csrfToken, ids);
      await api.context.dispose();
    }
  });
});
