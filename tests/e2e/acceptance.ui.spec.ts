import { expect, test } from '@playwright/test';
import { newSession, writeHeaders } from '../helpers/api-session';

test.describe('Phase 7 keyboard and output safety acceptance', () => {
  test('skip link appears on keyboard focus and the mobile menu opens with Enter', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.locator('.skip-link');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await expect(skip).toHaveAttribute('href', '#main');
    await expect(page.locator('#main')).toHaveCount(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const summary = page.locator('.mobile-menu > summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mobile-nav')).toBeVisible();
    const firstLink = page.locator('.mobile-nav .mobile-link').first();
    await firstLink.focus();
    await expect(firstLink).toBeFocused();
    await expect(firstLink).toHaveAttribute('href', /\//);
  });

  test('search query is rendered as escaped text and does not execute', async ({ page }) => {
    let dialogSeen = false;
    page.on('dialog', async (dialog) => {
      dialogSeen = true;
      await dialog.dismiss();
    });
    await page.goto('/wiki/search?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    await expect(page.locator('.empty-panel')).toContainText('<script>alert(1)</script>');
    await expect(page.locator('.empty-panel script')).toHaveCount(0);
    expect(dialogSeen).toBe(false);
  });

  test('homepage recent builds shows a real post and returns to its empty state after deletion', async ({ page }) => {
    const api = await newSession('user@test.local');
    let postId = '';
    const title = `Acceptance recent build ${Date.now()}`;
    try {
      const created = await api.context.post('/api/posts', {
        headers: writeHeaders(api.csrfToken),
        form: { title, body: 'This is a real non-DEMO post shown on the homepage.' },
      });
      expect(created.status()).toBe(201);
      postId = (await created.json()).post.id as string;

      await page.goto('/');
      const card = page.locator('.log-card', { hasText: title });
      await expect(card).toHaveCount(1);
      await expect(card.locator('.demo-badge')).toHaveCount(0);
      await expect(card.getByRole('link', { name: '打开记录' })).toHaveAttribute(
        'href',
        `/history/${postId}`,
      );

      const removed = await api.context.delete(`/api/posts/${postId}`, {
        headers: writeHeaders(api.csrfToken),
      });
      expect(removed.status()).toBe(200);
      postId = '';
      await page.reload();
      await expect(page.locator('.log-card', { hasText: title })).toHaveCount(0);
      await expect(page.locator('.log-section .empty-panel')).toBeVisible();
    } finally {
      if (postId) {
        await api.context.delete(`/api/posts/${postId}`, {
          headers: writeHeaders(api.csrfToken),
        });
      }
      await api.context.dispose();
    }
  });

  test('guest login links preserve a target without nesting the login URL', async ({ page }) => {
    await page.goto('/account/login?redirect=%2Fmap');
    const withTarget = await page.locator('.header-actions .account-links .header-login').getAttribute('href');
    expect(new URL(withTarget!, 'https://example.invalid').searchParams.get('redirect')).toBe('/map');

    await page.goto('/account/login?error=invalid_credentials');
    const plain = await page.locator('.header-actions .account-links .header-login').getAttribute('href');
    const redirect = new URL(plain!, 'https://example.invalid').searchParams.get('redirect');
    expect(redirect).toBe('/account');
    expect(redirect).not.toContain('/account/login');
  });

  test('prefers-reduced-motion removes smooth scrolling and visible transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const motion = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const button = getComputedStyle(document.querySelector('.btn') ?? document.body);
      return {
        scrollBehavior: root.scrollBehavior,
        transitionDuration: button.transitionDuration,
        animationDuration: button.animationDuration,
      };
    });
    expect(motion.scrollBehavior).toBe('auto');
    for (const value of [...motion.transitionDuration.split(','), ...motion.animationDuration.split(',')]) {
      expect(Number.parseFloat(value)).toBeLessThanOrEqual(0.001);
    }
  });
});
