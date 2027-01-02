import { expect, test } from '@playwright/test';

test.describe('Phase 6 account pages', () => {
  test('registration stays unverified until the code is entered, then username and password can be changed through the forms', async ({ page }) => {
    const unique = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `p6ui-${unique}@test.local`;
    const username = `p6ui_${unique}`.slice(0, 24);
    const renamed = `p6rn_${unique}`.slice(0, 24);
    await page.goto('/account/register');
    await page.getByLabel('用户名').fill(username);
    await page.getByLabel('邮箱').fill(email);
    await page.getByLabel('密码').fill('StrongPass1');
    await Promise.all([
      page.waitForURL(/\/account\/verify-email/),
      page.getByRole('button', { name: '创建账号' }).click(),
    ]);
    await expect(page.locator('.auth-card > .form-notice[role="status"]')).toContainText('新的验证码已经发出');
    await expect(page.locator('.form-notice-quiet')).toContainText('000000');

    await page.getByRole('link', { name: '去登录' }).click();
    await page.getByLabel('邮箱').fill(email);
    await page.getByLabel('密码').fill('StrongPass1');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/error=email_not_verified/);
    await expect(page.locator('.form-error')).toContainText('还没有验证');
    await page.getByRole('link', { name: '去验证邮箱或重新发送验证码' }).click();
    await expect(page).toHaveURL(/\/account\/verify-email/);
    await page.locator('#verify-code').fill('000000');
    await Promise.all([
      page.waitForURL(/\/account\/login\?verified=1/),
      page.getByRole('button', { name: '验证邮箱' }).click(),
    ]);
    await expect(page.locator('.form-notice')).toContainText('邮箱验证通过');
    await page.getByLabel('密码').fill('StrongPass1');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/\/account$/);

    const usernameForm = page.locator('form[action="/api/auth/change-username"]');
    await usernameForm.locator('#account-username').fill(renamed);
    await usernameForm.locator('#username-current-password').fill('StrongPass1');
    await Promise.all([
      page.waitForURL(/\/account\?updated=username$/),
      usernameForm.getByRole('button', { name: '保存用户名' }).click(),
    ]);
    await expect(page.locator('.form-notice')).toContainText('用户名已更新');
    await expect(page.locator('.account-card').first().locator('h2')).toHaveText(renamed);
    await expect(page.locator('.header-actions .account-menu summary')).toContainText(renamed);

    const passwordForm = page.locator('form[action="/api/auth/change-password"]');
    await passwordForm.locator('#password-current-password').fill('StrongPass1');
    await passwordForm.locator('#account-new-password').fill('NewStrongPass2');
    await Promise.all([
      page.waitForURL(/\/account\?updated=password$/),
      passwordForm.getByRole('button', { name: '更新密码' }).click(),
    ]);
    await expect(page.locator('.form-notice')).toContainText('其他设备上的登录会话已撤销');
    await Promise.all([
      page.waitForURL(/\/$/),
      page.getByRole('button', { name: '退出登录' }).click(),
    ]);
    await page.goto('/account/login');
    await page.getByLabel('邮箱').fill(email);
    await page.getByLabel('密码').fill('NewStrongPass2');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.locator('.account-card').first().locator('h2')).toHaveText(renamed);
  });

  test('forgot-password page sends the test code and reset-password page sets a usable new password', async ({ page }) => {
    const unique = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const email = `p6reset-${unique}@test.local`;
    const username = `p6rs_${unique}`.slice(0, 24);
    const registered = await page.request.post('/api/auth/register', {
      data: { email, username, password: 'StrongPass1' },
    });
    expect(registered.status()).toBe(201);

    await page.goto('/account/forgot-password');
    await page.getByLabel('邮箱').fill(email);
    await Promise.all([
      page.waitForURL(/\/account\/forgot-password\?email=.*&sent=1/),
      page.getByRole('button', { name: '发送重置验证码' }).click(),
    ]);
    await expect(page.locator('.auth-card > .form-notice[role="status"]')).toContainText('重置验证码已经发出');
    await page.getByRole('link', { name: '已经收到验证码，去重置密码' }).click();
    await expect(page).toHaveURL(/\/account\/reset-password/);
    await expect(page.locator('#reset-email')).toHaveValue(email);
    await page.locator('#reset-code').fill('000000');
    await page.locator('#reset-password').fill('ResetStrongPass2');
    await Promise.all([
      page.waitForURL(/\/account\/login\?reset=1/),
      page.getByRole('button', { name: '重置密码' }).click(),
    ]);
    await expect(page.locator('.form-notice')).toContainText('密码已重置');
    await page.getByLabel('密码').fill('ResetStrongPass2');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.locator('.account-facts')).toContainText('已验证');
  });

  test('admin and owner shortcuts are shown on the account page only to managers', async ({ page }) => {
    await page.goto('/account/login');
    await page.getByLabel('邮箱').fill('owner@test.local');
    await page.getByLabel('密码').fill('McMapTest123');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page).toHaveURL(/\/account$/);
    const shortcuts = page.locator('.account-admin-grid a');
    await expect(shortcuts).toHaveCount(5);
    await expect(page.locator('.account-admin-grid a[href="/admin/users"]')).toHaveCount(1);
    await expect(page.locator('.account-admin-grid a[href="/admin/tiles"]')).toHaveCount(1);
    await expect(page.locator('.account-admin-grid a[href="/wiki/edit"]')).toHaveCount(1);
    await expect(page.locator('.account-admin-grid a[href="/transit?edit=1"]')).toHaveCount(1);
    await expect(page.locator('.account-admin-grid a[href="/admin/settings"]')).toHaveCount(1);
  });
});
