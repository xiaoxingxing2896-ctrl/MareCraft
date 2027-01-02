import { expect, test } from '@playwright/test';

test.describe('Phase 2 portal pages', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('home presents gameplay examples, site entrances, QQ group link, live server status without addresses, and recent-build empty state', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: '服务器特色' })).toBeVisible();
    await expect(page.locator('.gameplay-card')).toHaveCount(3);
    await expect(page.locator('.gameplay-card').first()).toContainText('DEMO');
    await expect(page.getByRole('heading', { name: '一张世界，四扇入口' })).toBeVisible();
    await expect(page.locator('.portal-card')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: '近期建设' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '服务器状态' })).toBeVisible();
    await expect(page.locator('.home-info .server-address')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('worldeternal.xyz');
    await expect(page.locator('.hero-facts')).not.toContainText('服务器地址');
    await expect(page.locator('.server-status-node')).toHaveCount(5);
    await expect(page.locator('.home-info .server-status-region')).toHaveCount(5);
    for (const region of ['浙江', '江苏', '山东', '湖北', '香港']) {
      await expect(page.locator('.home-info')).toContainText(region);
    }
    await expect(page.locator('.home-info')).toContainText('20:00 开放');
    await expect(page.locator('.home-info')).toContainText('当前在线人数');
    await expect(page.locator('.server-status-ping')).toHaveCount(5);
    await expect(page.locator('.server-status-footer')).toContainText('/ 5 节点在线');
    await expect(page.locator('.server-status-players summary')).toContainText('在线玩家');
    await page.locator('.server-status-players summary').click();
    await expect(page.locator('.server-status-players')).toHaveAttribute('open', '');
    await expect(page.locator('.server-status-players')).toContainText('样本来自服务器状态查询');
    await expect(page.locator('.home-info .mod-chip')).toHaveCount(0);
    await expect(page.locator('.home-info')).not.toContainText('26.2 Fabric');
    await expect(page.getByRole('link', { name: '查看地图' })).toHaveAttribute('href', '/map');
    await expect(page.getByRole('link', { name: '加入服务器' })).toHaveAttribute('href', '/about#join');
    const qq = page.getByRole('link', { name: '加入 QQ 官群' });
    await expect(qq).toHaveAttribute(
      'href',
      /^mqqapi:\/\/card\/show_pslcard\?.*uin=730743375.*card_type=group/,
    );
    await expect(page.getByRole('link', { name: '了解服务器' })).toHaveCount(0);
    await expect(page.locator('.hero-actions .btn')).toHaveCount(2);
    await expect(page.locator('main')).not.toContainText('Phase 1');
  });

  test('about page contains a labeled demo banner, gameplay cards, server nodes and required mod links', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const response = await page.goto('/about');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('方块');
    await expect(page.locator('.about-banner')).toContainText('非服务器实拍');
    await expect(page.locator('.gameplay-card')).toHaveCount(3);
    await expect(page.locator('.gameplay-card').first()).toContainText('DEMO');
    await expect(page.locator('.about-info-list')).toContainText('服务器地址');
    await expect(page.locator('.about-info-list')).toContainText('游戏版本');
    await expect(page.locator('.about-info-list')).toContainText('26.2 Fabric');
    await expect(page.locator('.about-info-list .server-address')).toHaveCount(5);
    await expect(page.locator('.about-info-list')).toContainText('20:00 开放');
    const node = page.locator('.about-info-list .server-address', { hasText: 'hk.worldeternal.xyz' });
    await node.click();
    await expect(node.locator('[data-copy-label]')).toHaveText('已复制');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('hk.worldeternal.xyz');
    await expect(page.locator('.about-info-list .mod-chip')).toHaveCount(6);
    await expect(page.locator('.about-info-list')).toContainText('森罗物语：酒馆');
    await expect(page.locator('.about-info-list .mod-chip', { hasText: '聊天头像' })).toHaveAttribute(
      'href',
      'https://modrinth.com/mod/chat-heads',
    );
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

  test('home and thanks stay script-free; about loads only the same-origin copy script', async ({ request }) => {
    for (const path of ['/', '/thanks']) {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(html).not.toMatch(/<script\b/i);
      expect(html).not.toContain('unpkg.com');
      expect(html).not.toContain('cdn.jsdelivr.net');
    }
    const about = await request.get('/about');
    expect(about.status()).toBe(200);
    const aboutHtml = await about.text();
    const sources = [...aboutHtml.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
    expect(sources.length).toBeGreaterThan(0);
    for (const src of sources) expect(src).toMatch(/^\/_astro\//);
    expect(aboutHtml).not.toMatch(/<script\b(?![^>]*\bsrc=)/);
    expect(aboutHtml).not.toContain('unpkg.com');
    expect(aboutHtml).not.toContain('cdn.jsdelivr.net');
  });
});
