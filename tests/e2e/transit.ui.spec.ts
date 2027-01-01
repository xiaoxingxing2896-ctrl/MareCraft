import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import {
  baseURL,
  newSession,
  testPassword,
  writeHeaders,
} from '../helpers/api-session';

const jsonHeaders = (csrfToken: string) => ({
  ...writeHeaders(csrfToken),
  'content-type': 'application/json',
});

async function loginUi(page: Page, email: string, next: string): Promise<void> {
  await page.goto(`/account/login?redirect=${encodeURIComponent(next)}`);
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(testPassword);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(new URL(next, baseURL).toString());
}

async function getTransit(context: import('@playwright/test').APIRequestContext) {
  const response = await context.get('/api/transit');
  expect(response.status()).toBe(200);
  return response.json();
}

async function restoreBaseline(
  context: import('@playwright/test').APIRequestContext,
  csrfToken: string,
  baselineJson: string,
): Promise<void> {
  const current = await getTransit(context);
  if (JSON.stringify(current.document) === baselineJson) return;
  const response = await context.put('/api/transit', {
    headers: jsonHeaders(csrfToken),
    data: { version: current.version, data: JSON.parse(baselineJson) },
  });
  expect(response.status()).toBe(200);
}

test.describe('Phase 4 transit viewer and editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  test('guest viewer shows nine DEMO lines, legend, station details, hover/selection highlighting, zoom, pan, reset and keyboard controls without editor access', async ({ page }) => {
    const response = await page.goto('/transit');
    expect(response?.status()).toBe(200);
    await expect(page.locator('.transit-route')).toHaveCount(9);
    await expect(page.locator('.transit-station')).toHaveCount(23);
    await expect(page.locator('.transit-station-button')).toHaveCount(23);
    await expect(page.locator('.transit-legend li')).toHaveCount(4);
    await expect(page.locator('.transit-demo-notice')).toContainText('9 条线路');
    await expect(page.locator('#transit-editor')).toHaveCount(0);
    await expect(page.locator('.transit-heading-actions')).not.toContainText('维护模式');

    await page.locator('.transit-station-button', { hasText: '中央枢纽' }).click();
    await expect(page.locator('#transit-station-detail h2')).toHaveText('中央枢纽');
    await expect(page.locator('#transit-station-detail')).toContainText('DEMO 1 号线');
    await expect(page.locator('.transit-route.is-highlighted')).toHaveCount(5);
    await expect(page.locator('.transit-route.is-dimmed')).toHaveCount(4);
    await expect(page.locator('.transit-station.is-selected')).toHaveCount(1);

    const north = page.locator('.transit-station[data-station-id="north"]');
    await north.hover();
    await expect(page.locator('.transit-route.is-highlighted')).toHaveCount(3);
    await north.click();
    await expect(page.locator('#transit-station-detail h2')).toHaveText('北门');
    await expect(page.locator('#transit-station-detail')).toContainText('岔路 / 支线节点');
    await expect(page.locator('#transit-station-detail')).toContainText('DEMO 8 号线');

    await page.locator('#transit-zoom-in').click();
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.200');
    await page.locator('#transit-zoom-out').click();
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.000');
    await page.locator('.transit-svg').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-pan-x', '36.00');
    await page.keyboard.press('+');
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.200');
    await page.locator('#transit-zoom-reset').click();
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.000');
    await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-pan-x', '0.00');

    const svgBox = await page.locator('.transit-svg').boundingBox();
    expect(svgBox).toBeTruthy();
    const safePoint = await page.evaluate(({ x, y, width, height }) => {
      for (let fy = 0.15; fy <= 0.9; fy += 0.05) {
        for (let fx = 0.05; fx <= 0.95; fx += 0.05) {
          const px = Math.round(x + width * fx);
          const py = Math.round(y + height * fy);
          const elements = document.elementsFromPoint(px, py);
          if (
            elements.some((element) => element.closest('.transit-svg')) &&
            !elements.some((element) => element.closest('.transit-station'))
          ) {
            return { x: px, y: py };
          }
        }
      }
      return null;
    }, svgBox!);
    expect(safePoint).toBeTruthy();
    const emptyX = safePoint!.x;
    const emptyY = safePoint!.y;
    await page.mouse.move(emptyX, emptyY);
    await page.mouse.down();
    await page.mouse.move(emptyX + 72, emptyY + 28, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('#transit-app')).not.toHaveAttribute('data-transit-pan-x', '0.00');
    await page.locator('#transit-zoom-reset').click();

    await page.locator('.transit-svg').hover();
    await page.mouse.wheel(0, -200);
    await expect(page.locator('#transit-app')).not.toHaveAttribute('data-transit-zoom', '1.000');
    await page.locator('#transit-zoom-reset').click();

    await loginUi(page, 'user@test.local', '/transit?edit=1');
    await expect(page.locator('.transit-route')).toHaveCount(9);
    await expect(page.locator('#transit-editor')).toHaveCount(0);
    await expect(page.locator('.transit-heading-actions')).not.toContainText('维护模式');
  });

  test('admin maintenance mode adds, renames, deletes/undoes and drags nodes, saves to D1 with version increment and surfaces a stale-save conflict', async ({ page }) => {
    const api = await newSession('admin@test.local');
    let baselineJson = '';
    try {
      const baseline = await getTransit(api.context);
      baselineJson = JSON.stringify(baseline.document);

      await loginUi(page, 'admin@test.local', '/transit');
      await expect(page.locator('.transit-route')).toHaveCount(9);
      await expect(page.locator('#transit-editor')).toHaveCount(0);
      await page.goto('/transit?edit=1');
      await expect(page.locator('#transit-editor')).toBeVisible();
      await expect(page.locator('.transit-edit-pill')).toBeVisible();

      const stationCount = page.locator('.transit-station');
      await expect(stationCount).toHaveCount(23);
      await page.locator('#transit-add-line').selectOption('demo-line-8');
      await page.locator('#transit-add-node').click();
      await expect(stationCount).toHaveCount(24);
      await expect(page.locator('#transit-node-name')).toBeEnabled();
      await page.locator('#transit-node-name').fill('E2E 支线新站');
      await page.locator('#transit-node-name').press('Tab');
      await expect(page.locator('#transit-station-detail h2')).toHaveText('E2E 支线新站');

      await page.locator('#transit-delete-node').click();
      await expect(stationCount).toHaveCount(23);
      await page.locator('#transit-undo').click();
      await expect(stationCount).toHaveCount(24);
      await expect(page.locator('.transit-station-button', { hasText: 'E2E 支线新站' })).toHaveCount(1);

      await page.locator('.transit-station-button', { hasText: '西南端' }).click();
      const southwestern = page.locator('.transit-station[data-station-id="southwest-far"]');
      const transformBefore = await southwestern.getAttribute('transform');
      const shapeBox = await southwestern.locator('.station-shape').boundingBox();
      expect(shapeBox).toBeTruthy();
      await page.mouse.move(shapeBox!.x + shapeBox!.width / 2, shapeBox!.y + shapeBox!.height / 2);
      await page.mouse.down();
      await page.mouse.move(shapeBox!.x + shapeBox!.width / 2 + 70, shapeBox!.y + shapeBox!.height / 2 + 35, { steps: 6 });
      await page.mouse.up();
      await expect(southwestern).not.toHaveAttribute('transform', transformBefore ?? '');
      await expect(page.locator('#transit-station-detail h2')).toHaveText('西南端');

      const versionBefore = await page.locator('#transit-version').textContent();
      await page.locator('#transit-save').click();
      await expect(page.locator('#transit-editor-status')).toContainText('已保存到 D1，版本 v');
      const versionAfter = await page.locator('#transit-version').textContent();
      expect(Number(versionAfter?.replace('v', ''))).toBe(Number(versionBefore?.replace('v', '')) + 1);

      const saved = await getTransit(api.context);
      expect(saved.document.stations).toHaveLength(24);
      const added = saved.document.stations.find((station: { name: string }) => station.name === 'E2E 支线新站');
      expect(added).toBeTruthy();
      expect(saved.document.lines.find((line: { id: string }) => line.id === 'demo-line-8').stationIds).toContain(added.id);
      expect(saved.document.stations.find((station: { id: string }) => station.id === 'southwest-far').x).toBeGreaterThan(180);

      const external = JSON.parse(JSON.stringify(saved.document));
      external.stations.find((station: { id: string }) => station.id === 'central').name = '并发保存版本';
      const externalSave = await api.context.put('/api/transit', {
        headers: jsonHeaders(api.csrfToken),
        data: { version: saved.version, data: external },
      });
      expect(externalSave.status()).toBe(200);

      await page.locator('.transit-station-button', { hasText: '中央枢纽' }).click();
      await page.locator('#transit-node-status').selectOption('closed');
      await page.locator('#transit-save').click();
      await expect(page.locator('#transit-editor-error')).toBeVisible();
      await expect(page.locator('#transit-editor-error')).toContainText('保存冲突');
      await expect(page.locator('#transit-editor-error')).toContainText(`v${saved.version + 1}`);
      await expect(page.locator('#transit-editor-status')).toContainText('未保存');
      const afterConflict = await getTransit(api.context);
      expect(afterConflict.version).toBe(saved.version + 1);
      expect(afterConflict.document.stations.find((station: { id: string }) => station.id === 'central').name).toBe(
        '并发保存版本',
      );
    } finally {
      if (baselineJson) await restoreBaseline(api.context, api.csrfToken, baselineJson);
      await api.context.dispose();
    }
  });

  test('maintenance export produces JSON, standalone SVG and PNG consistent with the unsaved edited document', async ({ page }) => {
    await loginUi(page, 'admin@test.local', '/transit?edit=1');
    await expect(page.locator('#transit-editor')).toBeVisible();
    await page.locator('#transit-add-line').selectOption('demo-line-9');
    await page.locator('#transit-add-node').click();
    await page.locator('#transit-node-name').fill('导出测试节点');
    await page.locator('#transit-node-name').press('Tab');
    await expect(page.locator('#transit-station-detail h2')).toHaveText('导出测试节点');

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#transit-export-json').click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^marecraft-transit-v\d+\.json$/);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const exportedJson = JSON.parse(fs.readFileSync(jsonPath!, 'utf8'));
    expect(exportedJson.stations.some((station: { name: string }) => station.name === '导出测试节点')).toBe(true);
    expect(exportedJson.lines).toHaveLength(9);

    const [svgDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#transit-export-svg').click(),
    ]);
    expect(svgDownload.suggestedFilename()).toMatch(/^marecraft-transit-v\d+\.svg$/);
    const svgPath = await svgDownload.path();
    expect(svgPath).toBeTruthy();
    const svgText = fs.readFileSync(svgPath!, 'utf8');
    expect(svgText).toContain('<svg');
    expect(svgText).toContain('导出测试节点');
    expect(svgText).toContain('DEMO 9 号线');
    expect(svgText).toContain('DEMO · 示例交通图');
    expect(svgText).toContain('viewBox="0 0 1000 680"');

    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#transit-export-png').click(),
    ]);
    expect(pngDownload.suggestedFilename()).toMatch(/^marecraft-transit-v\d+\.png$/);
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    const png = fs.readFileSync(pngPath!);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(2000);
    expect(png.readUInt32BE(20)).toBe(1360);
    await expect(page.locator('#transit-editor-status')).toContainText('已导出 PNG');
  });
});
