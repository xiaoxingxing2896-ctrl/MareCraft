import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import { baseURL, newSession, writeHeaders } from '../helpers/api-session';

const jsonHeaders = (csrfToken: string) => ({
  ...writeHeaders(csrfToken),
  'content-type': 'application/json',
});

async function getTransit(context: APIRequestContext) {
  const response = await context.get('/api/transit');
  expect(response.status()).toBe(200);
  return response.json();
}

async function restoreBaseline(
  context: APIRequestContext,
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

test.describe('Phase 4 transit API', () => {
  test('public read exposes the 9-line DEMO document while writes require admin/owner, CSRF and valid data', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    try {
      const initial = await getTransit(guest);
      expect(initial.document.isDemo).toBe(true);
      expect(initial.document.lines).toHaveLength(9);
      expect(initial.document.stations).toHaveLength(23);
      expect(initial.document.lines.every((line: { name: string }) => line.name.startsWith('DEMO '))).toBe(true);
      const baselineJson = JSON.stringify(initial.document);

      const unauth = await guest.put('/api/transit', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: { version: initial.version, data: initial.document },
      });
      expect(unauth.status()).toBe(401);

      const forbidden = await user.context.put('/api/transit', {
        headers: jsonHeaders(user.csrfToken),
        data: { version: initial.version, data: initial.document },
      });
      expect(forbidden.status()).toBe(403);
      expect((await forbidden.json()).error.code).toBe('forbidden');

      const noCsrf = await admin.context.put('/api/transit', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: { version: initial.version, data: initial.document },
      });
      expect(noCsrf.status()).toBe(403);
      expect((await noCsrf.json()).error.code).toBe('csrf');

      const invalidVersion = await admin.context.put('/api/transit', {
        headers: jsonHeaders(admin.csrfToken),
        data: { version: -1, data: initial.document },
      });
      expect(invalidVersion.status()).toBe(422);

      const invalidDocument = {
        ...initial.document,
        stations: initial.document.stations.slice(1),
      };
      const invalid = await admin.context.put('/api/transit', {
        headers: jsonHeaders(admin.csrfToken),
        data: { version: initial.version, data: invalidDocument },
      });
      expect(invalid.status()).toBe(422);
      expect(Array.isArray((await invalid.json()).error.errors)).toBe(true);

      const after = await getTransit(guest);
      expect(JSON.stringify(after.document)).toBe(baselineJson);
      expect(after.version).toBe(initial.version);
    } finally {
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose()]);
    }
  });

  test('admin save persists to D1 with an incremented version and a stale owner save receives 409', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const admin = await newSession('admin@test.local');
    const owner = await newSession('owner@test.local');
    let baselineJson = '';
    try {
      const baseline = await getTransit(guest);
      baselineJson = JSON.stringify(baseline.document);
      const changed = JSON.parse(baselineJson);
      const central = changed.stations.find((station: { id: string }) => station.id === 'central');
      central.name = '中央枢纽 · 并发保存测试';
      changed.stations.find((station: { id: string }) => station.id === 'southwest-far').x = 240;

      const saved = await admin.context.put('/api/transit', {
        headers: jsonHeaders(admin.csrfToken),
        data: { version: baseline.version, data: changed },
      });
      expect(saved.status()).toBe(200);
      const savedBody = await saved.json();
      expect(savedBody.version).toBe(baseline.version + 1);
      expect(savedBody.updatedBy).toBe('test_admin');
      expect(savedBody.document.stations.find((station: { id: string }) => station.id === 'central').name).toBe(
        '中央枢纽 · 并发保存测试',
      );

      const publicAfter = await getTransit(guest);
      expect(publicAfter.version).toBe(baseline.version + 1);
      expect(publicAfter.document.stations.find((station: { id: string }) => station.id === 'southwest-far').x).toBe(240);

      const stale = await owner.context.put('/api/transit', {
        headers: jsonHeaders(owner.csrfToken),
        data: { version: baseline.version, data: baseline.document },
      });
      expect(stale.status()).toBe(409);
      const staleBody = await stale.json();
      expect(staleBody.error.code).toBe('conflict');
      expect(staleBody.error.fields.currentVersion).toBe(String(baseline.version + 1));
      expect((await getTransit(guest)).document.stations.find((station: { id: string }) => station.id === 'central').name).toBe(
        '中央枢纽 · 并发保存测试',
      );

      const latest = await getTransit(owner.context);
      const ownerRestore = await owner.context.put('/api/transit', {
        headers: jsonHeaders(owner.csrfToken),
        data: { version: latest.version, data: baseline.document },
      });
      expect(ownerRestore.status()).toBe(200);
      expect((await ownerRestore.json()).version).toBe(latest.version + 1);
      expect(JSON.stringify((await getTransit(guest)).document)).toBe(baselineJson);
    } finally {
      if (baselineJson) await restoreBaseline(admin.context, admin.csrfToken, baselineJson);
      await Promise.all([guest.dispose(), admin.context.dispose(), owner.context.dispose()]);
    }
  });
});
