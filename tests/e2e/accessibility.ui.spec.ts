import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { baseURL } from '../helpers/api-session';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function scan(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  const violations = results.violations.filter((entry) => entry.nodes.length > 0);
  const summary = violations.map((entry) => ({
    id: entry.id,
    impact: entry.impact,
    nodes: entry.nodes.slice(0, 5).map((node) => ({
      target: node.target,
      summary: node.failureSummary,
    })),
  }));
  expect(violations, `${label}: ${JSON.stringify(summary, null, 2)}`).toEqual([]);
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.context().addCookies([{ name: 'mc_theme', value: theme, url: baseURL }]);
}

async function loginOwner(page: Page) {
  await page.goto('/account/login');
  await page.getByLabel('邮箱').fill('owner@test.local');
  await page.getByLabel('密码').fill('McMapTest123');
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/account$/);
}

const publicPages = [
  '/',
  '/about',
  '/thanks',
  '/history',
  '/transit',
  '/wiki',
  '/wiki/start',
  '/map',
  '/account/login',
  '/account/register',
  '/account/verify-email',
  '/account/forgot-password',
  '/account/reset-password',
];

const ownerPages = ['/account', '/admin/users', '/admin/tiles', '/admin/settings', '/wiki/edit', '/wiki/edit/start', '/history/new'];

const mobilePages = ['/', '/history', '/transit', '/wiki', '/account', '/admin/users', '/admin/tiles', '/admin/settings'];

test.describe('Phase 7 accessibility', () => {
  test('public pages have no WCAG A/AA violations in light or dark theme', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      for (const url of publicPages) {
        await page.goto(url);
        await scan(page, `guest/${theme} ${url}`);
      }
    }
  });

  test('owner account and management pages have no WCAG A/AA violations in light or dark theme', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginOwner(page);
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      for (const url of ownerPages) {
        await page.goto(url);
        await scan(page, `owner/${theme} ${url}`);
      }
    }
  });

  test('key pages have no WCAG A/AA violations at 390px', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginOwner(page);
    await setTheme(page, 'light');
    for (const url of mobilePages) {
      await page.goto(url);
      await scan(page, `owner/light/mobile ${url}`);
    }
  });
});
