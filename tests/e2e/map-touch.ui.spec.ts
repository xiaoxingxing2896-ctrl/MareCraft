import { expect, test } from '@playwright/test';
import { baseURL } from '../helpers/api-session';

test.describe('Phase 7 map touch acceptance', () => {
  test('Chromium touch emulation drags and two-finger zooms the map while markers remain interactive', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1200, height: 900 },
      hasTouch: true,
    });
    const page = await context.newPage();
    try {
      await page.goto('/map', { waitUntil: 'networkidle' });
      await expect(page.locator('#map-loading')).toBeHidden();
      await expect(page.locator('.leaflet-image-layer').first()).toBeVisible();
      await expect(page.locator('.map-pin')).toHaveCount(5);
      await expect(page.locator('.leaflet-control-zoom-in')).toBeVisible();
      await expect(page.locator('.leaflet-control-zoom-out')).toBeVisible();
      await expect(page.locator('#map')).toHaveAttribute('data-zoom', '-2');
      await expect(page.locator('#map')).toHaveAttribute('data-center-x', '0');
      await expect(page.locator('#map')).toHaveAttribute('data-center-z', '0');

      const cdp = await context.newCDPSession(page);
      const touch = (
        type: 'touchStart' | 'touchMove' | 'touchEnd',
        points: Array<[number, number, number]>,
      ) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
        });
      const box = await page.locator('#map').boundingBox();
      expect(box).toBeTruthy();
      const cx = Math.round(box!.x + box!.width / 2);
      const cy = Math.round(box!.y + box!.height / 2);

      await touch('touchStart', [[cx, cy, 1]]);
      for (let step = 1; step <= 8; step += 1) {
        await touch('touchMove', [[cx + step * 14, cy + step * 6, 1]]);
        await page.waitForTimeout(20);
      }
      await touch('touchEnd', []);
      await expect.poll(async () => page.locator('#map').getAttribute('data-center-x')).not.toBe('0');
      await expect(page.locator('#map')).toHaveAttribute('data-zoom', '-2');
      await expect(page.locator('.map-pin')).toHaveCount(5);

      await touch('touchStart', [[cx - 40, cy, 1], [cx + 40, cy, 2]]);
      for (let step = 1; step <= 8; step += 1) {
        const distance = 40 + step * 10;
        await touch('touchMove', [[cx - distance, cy, 1], [cx + distance, cy, 2]]);
        await page.waitForTimeout(30);
      }
      await touch('touchEnd', []);
      await expect.poll(async () => page.locator('#map').getAttribute('data-zoom')).toBe('-0.5');
      await expect(page.locator('.map-pin')).toHaveCount(5);

      const visiblePinIndex = await page.evaluate(() => {
        const map = document.querySelector('#map')?.getBoundingClientRect();
        if (!map) return -1;
        const pins = [...document.querySelectorAll('.map-pin-wrap')];
        return pins.findIndex((pin) => {
          const rect = pin.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.left >= map.left &&
            rect.right <= map.right &&
            rect.top >= map.top &&
            rect.bottom <= map.bottom
          );
        });
      });
      expect(visiblePinIndex).toBeGreaterThanOrEqual(0);
      await page.locator('.map-pin-wrap').nth(visiblePinIndex).tap();
      await expect(page.locator('.leaflet-popup-content')).toBeVisible();
      await expect(page.locator('.marker-row.is-active')).toHaveCount(1);

      await page.locator('#map-reset').tap();
      await expect(page.locator('#map')).toHaveAttribute('data-zoom', '-2');
      await expect(page.locator('#map')).toHaveAttribute('data-center-x', '0');
      await expect(page.locator('#map')).toHaveAttribute('data-center-z', '0');
      await expect(page.locator('.map-pin')).toHaveCount(5);
    } finally {
      await context.close();
    }
  });

  test('Chromium touch emulation pans and pinches the transit SVG, then a station remains selectable', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1200, height: 900 },
      hasTouch: true,
    });
    const page = await context.newPage();
    try {
      await page.goto('/transit', { waitUntil: 'networkidle' });
      await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.000');
      await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-pan-x', '0.00');
      await expect(page.locator('.transit-station')).toHaveCount(23);
      await expect(page.locator('.transit-route')).toHaveCount(9);

      const cdp = await context.newCDPSession(page);
      const touch = (
        type: 'touchStart' | 'touchMove' | 'touchEnd',
        points: Array<[number, number, number]>,
      ) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
        });
      const box = await page.locator('.transit-svg').boundingBox();
      expect(box).toBeTruthy();
      const safePoint = await page.evaluate(({ x, y, width, height }) => {
        const stations = [...document.querySelectorAll('.transit-station')].map((element) =>
          element.getBoundingClientRect(),
        );
        for (let fy = 0.2; fy <= 0.85; fy += 0.02) {
          for (let fx = 0.2; fx <= 0.85; fx += 0.02) {
            const px = Math.round(x + width * fx);
            const py = Math.round(y + height * fy);
            const clearOfStations = stations.every(
              (rect) =>
                px + 130 < rect.left ||
                px - 130 > rect.right ||
                py + 25 < rect.top ||
                py - 25 > rect.bottom,
            );
            if (!clearOfStations) continue;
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
      }, box!);
      expect(safePoint).toBeTruthy();
      const cx = safePoint!.x;
      const cy = safePoint!.y;

      await touch('touchStart', [[cx, cy, 1]]);
      for (let step = 1; step <= 8; step += 1) {
        await touch('touchMove', [[cx + step * 10, cy + step * 5, 1]]);
        await page.waitForTimeout(20);
      }
      await touch('touchEnd', []);
      await expect.poll(async () => page.locator('#transit-app').getAttribute('data-transit-pan-x')).not.toBe('0.00');
      await expect(page.locator('#transit-app')).not.toHaveAttribute('data-transit-pan-y', '0.00');

      await touch('touchStart', [[cx - 40, cy, 1], [cx + 40, cy, 2]]);
      for (let step = 1; step <= 8; step += 1) {
        const distance = 40 + step * 10;
        await touch('touchMove', [[cx - distance, cy, 1], [cx + distance, cy, 2]]);
        await page.waitForTimeout(30);
      }
      await touch('touchEnd', []);
      await expect.poll(async () => page.locator('#transit-app').getAttribute('data-transit-zoom')).not.toBe('1.000');
      await expect(page.locator('.transit-route')).toHaveCount(9);

      await page.locator('#transit-zoom-reset').tap();
      await expect(page.locator('#transit-app')).toHaveAttribute('data-transit-zoom', '1.000');
      await page.locator('.transit-station[data-station-id="north"]').tap();
      await expect(page.locator('#transit-station-detail')).toContainText('北门岔路');
    } finally {
      await context.close();
    }
  });
});
