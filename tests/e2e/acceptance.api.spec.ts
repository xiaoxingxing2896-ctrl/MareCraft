import { expect, test } from '@playwright/test';

test.describe('Phase 7 delivery acceptance', () => {
  test('HTML and API responses carry security headers and no-store caching while built assets are immutable', async ({ request }) => {
    const home = await request.get('/');
    expect(home.status()).toBe(200);
    const headers = home.headers();
    expect(headers['cache-control']).toContain('private, no-store');
    expect(headers['vary']).toContain('Cookie');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['content-security-policy']).toContain("form-action 'self'");

    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(health.headers()['cache-control']).toContain('no-store');
    expect(health.headers()['content-type']).toContain('application/json');

    const body = await home.text();
    const stylesheet = body.match(/<link[^>]+href="(\/_astro\/[^"]+\.css)"/)?.[1];
    expect(stylesheet).toBeTruthy();
    const asset = await request.get(stylesheet!);
    expect(asset.status()).toBe(200);
    expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(asset.headers()['content-type']).toContain('text/css');
  });
});
