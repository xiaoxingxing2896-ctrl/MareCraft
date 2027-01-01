import { expect, test } from '@playwright/test';

const baseURL = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:4321';

async function waitForMap(page: import('@playwright/test').Page) {
  await expect(page.locator('#map-loading')).toBeHidden();
  await expect(page.locator('#map-health')).toContainText('站点健康：正常');
  await expect(page.locator('.leaflet-image-layer').first()).toBeVisible();
}

async function loginForMap(page: import('@playwright/test').Page, email: string) {
  await page.goto('/account/login?redirect=/map');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill('McMapTest123');
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/map$/);
  await waitForMap(page);
}

test.describe('Phase 3 map page', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  test('guest can switch worlds, see DEMO tiles, filter markers, read cursor coordinates, jump, reset and use map/list highlighting', async ({ page }) => {
    const response = await page.goto('/map');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Minecraft 地图');
    await expect(page.locator('.map-demo-notice')).toContainText('示例数据');
    await waitForMap(page);

    await expect(page.locator('.leaflet-image-layer')).toHaveCount(4);
    await expect(page.locator('.leaflet-image-layer[data-tile-layer="overlay"]')).toHaveCount(1);
    await expect(page.locator('.leaflet-image-layer[data-tile-layer="base"]')).toHaveCount(3);
    await expect(page.locator('#map-tile-status')).toContainText('有效瓦片 4 张');
    await expect(page.locator('.marker-row')).toHaveCount(5);
    await expect(page.locator('.map-pin')).toHaveCount(5);
    await expect(page.locator(`.marker-row[data-marker-id="demo-marker-overworld-private-base"]`)).toHaveCount(0);
    await expect(page.getByRole('link', { name: '登录后新增' })).toHaveAttribute('href', /\/account\/login\?redirect=/);
    await expect(page.locator('#marker-mine-filter')).toHaveCount(0);

    await page.locator('.world-tabs a', { hasText: '下界' }).click();
    await expect(page).toHaveURL(/\/map\?world=nether$/);
    await waitForMap(page);
    await expect(page.locator('.marker-row')).toHaveCount(3);
    await expect(page.locator('.marker-row').first()).toContainText('下界');
    await expect(page.locator('.leaflet-image-layer')).toHaveCount(4);

    await page.locator('.world-tabs a', { hasText: '主世界' }).click();
    await expect(page).toHaveURL(/\/map\?world=overworld$/);
    await waitForMap(page);
    await expect(page.locator('.marker-row')).toHaveCount(5);

    await page.locator('#marker-search').fill('农场');
    await expect(page.locator('.marker-row:visible')).toHaveCount(1);
    await expect(page.locator('.marker-row:visible')).toContainText('DEMO · 示例农场');
    await expect(page.locator('#marker-filter-note')).toContainText('显示 1 / 5 条标注');
    await page.locator('#marker-search').fill('');
    await page.locator('#marker-filter-category').selectOption('mine');
    await expect(page.locator('.marker-row:visible')).toHaveCount(1);
    await expect(page.locator('.marker-row:visible')).toContainText('DEMO · 示例矿洞');
    await page.locator('#marker-filter-category').selectOption('all');
    await expect(page.locator('.marker-row:visible')).toHaveCount(5);
    await page.locator('#marker-filter-visibility').selectOption('private');
    await expect(page.locator('.marker-row:visible')).toHaveCount(0);
    await expect(page.locator('#marker-empty')).toBeVisible();
    await page.locator('#marker-filter-visibility').selectOption('public');
    await expect(page.locator('.marker-row:visible')).toHaveCount(5);
    await page.locator('#marker-filter-visibility').selectOption('all');

    const box = await page.locator('#map').boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.locator('#map-cursor-coords')).toHaveText(/^X -?\d+ \/ Z -?\d+$/);

    await page.locator('#jump-x').fill('123');
    await page.locator('#jump-z').fill('-45');
    await page.locator('#map-jump button[type="submit"]').click();
    await expect(page.locator('#map-jump-message')).toContainText('已跳转到 X 123 / Z -45');
    await expect(page.locator('#map')).toHaveAttribute('data-center-x', '123');
    await expect(page.locator('#map')).toHaveAttribute('data-center-z', '-45');
    await expect(page.locator('#map-center-coords')).toHaveText('X 123 / Z -45');

    await page.locator('#map-reset').click();
    await expect(page.locator('#map')).toHaveAttribute('data-center-x', '0');
    await expect(page.locator('#map')).toHaveAttribute('data-center-z', '0');
    await expect(page.locator('#map-jump-message')).toContainText('已回到瓦片范围');
    await expect(page.locator('#map-center-coords')).toHaveText('X 0 / Z 0');

    const zoomBefore = await page.locator('#map').getAttribute('data-zoom');
    expect(zoomBefore).toBeTruthy();
    await page.locator('.leaflet-control-zoom-in').click();
    await expect(page.locator('#map')).not.toHaveAttribute('data-zoom', zoomBefore ?? '');
    await page.locator('.leaflet-control-zoom-out').click();
    await expect(page.locator('#map')).toHaveAttribute('data-zoom', zoomBefore ?? '');

    await page.locator('#jump-x').fill('512');
    await page.locator('#jump-z').fill('512');
    await page.locator('#map-jump button[type="submit"]').click();
    for (let step = 0; step < 5; step += 1) {
      await page.locator('.leaflet-control-zoom-in').click();
    }
    await expect.poll(async () => page.locator('.leaflet-image-layer').count()).toBe(1);
    await expect(page.locator('.leaflet-image-layer[data-tile-layer="overlay"]')).toHaveCount(1);
    await page.locator('#map-reset').click();
    await expect(page.locator('#map')).toHaveAttribute('data-center-x', '0');
    await expect(page.locator('#map')).toHaveAttribute('data-center-z', '0');
    await expect(page.locator('.leaflet-image-layer')).toHaveCount(4);

    const spawnRow = page.locator('.marker-row[data-marker-id="demo-marker-overworld-spawn"]');
    await spawnRow.locator('.marker-focus').click();
    await expect(spawnRow).toHaveClass(/is-active/);
    await expect(page.locator('.leaflet-popup-content')).toContainText('DEMO · 主世界出生点');

    await page.locator('.leaflet-popup-close-button').click();
    await expect(page.locator('.leaflet-popup')).toHaveCount(0);
    await page.locator('.map-pin-wrap[title="DEMO · 示例木屋"]').click();
    await expect(page.locator('.marker-row[data-marker-id="demo-marker-overworld-building"]')).toHaveClass(/is-active/);
  });

  test('logged-in player adds, edits to private and deletes their own marker through the map dialog', async ({ page }) => {
    const title = `UI 测试标注 ${Date.now()}`;
    const editedTitle = `${title} 已编辑`;
    let createdId = '';
    try {
      await loginForMap(page, 'user@test.local');
      await expect(page.locator('.marker-row')).toHaveCount(6);
      await expect(page.locator('.marker-row[data-marker-id="demo-marker-overworld-private-base"]')).toBeVisible();
      await expect(page.locator('.map-viewer-note')).toContainText('以玩家身份查看');
      await expect(page.locator('#marker-add')).toBeVisible();

      await page.locator('#marker-mine-filter').check();
      await expect(page.locator('.marker-row:visible')).toHaveCount(1);
      await expect(page.locator('.marker-row:visible')).toContainText('DEMO · 玩家的私有基地');
      await expect(page.locator('.marker-row[data-marker-id="demo-marker-overworld-building"]')).toBeHidden();
      await page.locator('#marker-mine-filter').uncheck();
      await expect(page.locator('.marker-row:visible')).toHaveCount(6);
      await page.locator('#marker-filter-visibility').selectOption('private');
      await expect(page.locator('.marker-row:visible')).toHaveCount(1);
      await expect(page.locator('.marker-row:visible')).toContainText('DEMO · 玩家的私有基地');
      await page.locator('#marker-filter-visibility').selectOption('all');

      await page.locator('#marker-add').click();
      await expect(page.locator('#marker-dialog')).toBeVisible();
      await expect(page.locator('#marker-dialog-title')).toHaveText('新增标注');
      await page.locator('#marker-title').fill(title);
      await page.locator('#marker-x').fill('123');
      await page.locator('#marker-z').fill('-45');
      await page.locator('#marker-category').selectOption('base');
      await page.locator('#marker-icon').fill('⌂');
      await page.locator('#marker-description').fill('通过地图对话框创建的自动化测试标注');
      await Promise.all([
        page.waitForEvent('load'),
        page.locator('#marker-form button[type="submit"]').click(),
      ]);
      await waitForMap(page);

      const createdRow = page.locator('.marker-row', { hasText: title });
      await expect(createdRow).toBeVisible();
      createdId = (await createdRow.getAttribute('data-marker-id')) ?? '';
      expect(createdId).toBeTruthy();
      await expect(createdRow).toHaveAttribute('data-owner-username', 'test_user');
      await expect(createdRow).toHaveAttribute('data-demo', '0');
      await expect(createdRow).toContainText('X 123 / Z -45');
      await expect(createdRow.locator('.marker-symbol')).toHaveText('⌂');

      await createdRow.getByRole('button', { name: '编辑' }).click();
      await expect(page.locator('#marker-dialog-title')).toHaveText('编辑标注');
      await expect(page.locator('#marker-title')).toHaveValue(title);
      await expect(page.locator('#marker-x')).toHaveValue('123');
      await expect(page.locator('#marker-z')).toHaveValue('-45');
      await page.locator('#marker-title').fill(editedTitle);
      await page.locator('#marker-z').fill('-47');
      await page.locator('#marker-public').uncheck();
      await Promise.all([
        page.waitForEvent('load'),
        page.locator('#marker-form button[type="submit"]').click(),
      ]);
      await waitForMap(page);

      const editedRow = page.locator(`.marker-row[data-marker-id="${createdId}"]`);
      await expect(editedRow).toBeVisible();
      await expect(editedRow).toContainText(editedTitle);
      await expect(editedRow).toHaveAttribute('data-public', '0');
      await expect(editedRow).toContainText('私有');
      await expect(editedRow).toContainText('X 123 / Z -47');

      await page.locator('#marker-mine-filter').check();
      await expect(editedRow).toBeVisible();
      await expect(page.locator('.marker-row[data-marker-id="demo-marker-overworld-private-base"]')).toBeVisible();
      await expect(page.locator('.marker-row[data-marker-id="demo-marker-overworld-building"]')).toBeHidden();

      page.once('dialog', (dialog) => {
        void dialog.accept();
      });
      await Promise.all([
        page.waitForEvent('load'),
        editedRow.getByRole('button', { name: '删除' }).click(),
      ]);
      await waitForMap(page);
      await expect(page.locator(`.marker-row[data-marker-id="${createdId}"]`)).toHaveCount(0);
      createdId = '';
    } finally {
      if (createdId) {
        const me = await page.context().request.get(`${baseURL}/api/auth/me`);
        if (me.ok()) {
          const { csrfToken } = await me.json();
          await page.context().request.delete(`${baseURL}/api/map/markers/${createdId}`, {
            headers: { 'x-csrf-token': csrfToken },
          });
        }
      }
    }
  });
});
