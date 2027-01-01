import { expect, test } from '@playwright/test';

test.describe('Phase 1 shell and account UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('home page exposes the shell, navigation, and test-mode notice', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('把世界');
    await expect(page.getByRole('navigation', { name: '主导航' })).toContainText('地图');
    await expect(page.getByRole('navigation', { name: '主导航' })).toContainText('Wiki');
    await expect(page.locator('.test-banner')).toContainText('TEST MODE');
  });

  test('theme button starts with system default and cycles system/light/dark with persistence', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
    const button = page.locator('.header-actions .theme-toggle');
    await expect(button).toContainText('跟随系统');
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(button).toContainText('浅色');
    expect(
      (await page.context().cookies('http://127.0.0.1:4321')).find((cookie) => cookie.name === 'mc_theme')?.value,
    ).toBe('light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(button).toContainText('深色');
    expect(
      (await page.context().cookies('http://127.0.0.1:4321')).find((cookie) => cookie.name === 'mc_theme')?.value,
    ).toBe('dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await button.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
    await expect(button).toContainText('跟随系统');
    expect(
      (await page.context().cookies('http://127.0.0.1:4321')).find((cookie) => cookie.name === 'mc_theme')?.value,
    ).toBe('system');
  });

  test('first visit follows the system preference without writing a theme cookie', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
    await expect(page.locator('.header-actions .theme-toggle')).toContainText('跟随系统');
    expect(
      (await page.context().cookies('http://127.0.0.1:4321')).find((cookie) => cookie.name === 'mc_theme'),
    ).toBeUndefined();
  });

  test('login through the native form sets a cookie and survives refresh', async ({ page, context }) => {
    await page.goto('/account/login');
    await page.getByLabel('邮箱').fill('owner@test.local');
    await page.getByLabel('密码').fill('McMapTest123');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('账户中心');
    await expect(page.locator('.header-actions .account-menu summary')).toContainText('test_owner');

    const session = (await context.cookies('http://127.0.0.1:4321')).find(
      (cookie) => cookie.name === 'mc_session',
    );
    expect(session).toBeTruthy();
    expect(session?.httpOnly).toBe(true);
    expect(session?.sameSite).toBe('Lax');
    expect(session?.path).toBe('/');

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('账户中心');
    await expect(page.locator('.header-actions .account-menu summary')).toContainText('test_owner');
    await expect(page.locator('.account-facts')).toContainText('所有者');

    await page.getByRole('button', { name: '退出登录' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account\/login/);
  });

  test('the mobile menu exposes navigation and tools', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.primary-nav')).toBeHidden();
    await page.locator('.mobile-menu > .mobile-summary').click();
    await expect(page.locator('.mobile-nav')).toBeVisible();
    await expect(page.locator('.mobile-nav').getByRole('link', { name: 'Wiki' })).toBeVisible();
    await expect(page.locator('.mobile-tools')).toContainText('主题');
  });

  test('unknown routes return the 404 page with HTTP 404', async ({ page }) => {
    const response = await page.goto('/this-route-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('没有路标');
    await expect(page.getByRole('link', { name: '返回首页' }).first()).toBeVisible();
  });
});
