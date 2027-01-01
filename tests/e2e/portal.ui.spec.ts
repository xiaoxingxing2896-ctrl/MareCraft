import { expect, test } from '@playwright/test';

test.describe('Phase 2 portal pages', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('home presents gameplay examples, site entrances, honest pending server data, and recent-build empty state', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: '服务器特色' })).toBeVisible();
    await expect(page.locator('.gameplay-card')).toHaveCount(3);
    await expect(page.locator('.gameplay-card').first()).toContainText('DEMO');
    await expect(page.getByRole('heading', { name: '一张世界，四扇入口' })).toBeVisible();
    await expect(page.locator('.portal-card')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: '近期建设' })).toBeVisible();
    await expect(page.locator('.home-info')).toContainText('服务器地址');
    await expect(page.locator('.home-info')).toContainText('待补充');
    await expect(page.getByRole('link', { name: '查看地图' })).toHaveAttribute('href', '/map');
    await expect(page.getByRole('link', { name: '了解服务器' })).toHaveAttribute('href', '/about');
    await expect(page.locator('main')).not.toContainText('Phase 1');
  });

  test('about page contains a labeled demo banner, gameplay cards, and pending connection fields', async ({ page }) => {
    const response = await page.goto('/about');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('方块');
    await expect(page.locator('.about-banner')).toContainText('非服务器实拍');
    await expect(page.locator('.gameplay-card')).toHaveCount(3);
    await expect(page.locator('.gameplay-card').first()).toContainText('DEMO');
    await expect(page.locator('.about-info-list')).toContainText('服务器地址');
    await expect(page.locator('.about-info-list')).toContainText('游戏版本');
    await expect(page.locator('.about-info-list')).toContainText('待补充');
    const projectLink = page.getByRole('link', { name: 'GitHub 项目仓库' });
    await expect(projectLink).toHaveAttribute('href', 'https://github.com/xiaoxingxing2896-ctrl/MareCraft');
  });

  test('thanks page groups demo members A-Z and credits the three reference projects', async ({ page }) => {
    const response = await page.goto('/thanks');
    expect(response?.status()).toBe(200);
    await expect(page.locator('.demo-notice')).toContainText('不是 MareCraft 的真实成员名单');
    const initials = await page.locator('.thanks-initial').allTextContents();
    expect([...initials].sort()).toEqual(initials);
    await expect(page.locator('.member-chip')).toHaveCount(12);
    await expect(page.locator('.member-chip').first()).toContainText('示例成员');
    await expect(page.locator('.credit-card')).toHaveCount(3);
    await expect(page.locator('.credit-grid')).toContainText('mc-map-server');
    await expect(page.locator('.credit-grid')).toContainText('RyuChan');
    await expect(page.locator('.credit-grid')).toContainText("Wan's Mcweb");
  });

  test('content pages do not ship client JavaScript or external scripts', async ({ request }) => {
    for (const path of ['/', '/about', '/thanks']) {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(html).not.toMatch(/<script\b/i);
      expect(html).not.toContain('unpkg.com');
      expect(html).not.toContain('cdn.jsdelivr.net');
    }
  });
});
