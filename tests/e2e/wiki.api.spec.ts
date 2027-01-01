import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import { baseURL, fixture, newSession, writeHeaders } from '../helpers/api-session';
import { makeGif } from '../helpers/images';
import { MAX_WIKI_IMAGE_BYTES } from '../../src/lib/wiki-validation';

const jsonHeaders = (csrfToken: string) => ({
  ...writeHeaders(csrfToken),
  'content-type': 'application/json',
});

async function pageVersion(context: APIRequestContext, slug: string): Promise<number | null> {
  const response = await context.get(`/api/wiki/pages/${slug}`);
  if (!response.ok()) return null;
  return (await response.json()).page.version as number;
}

async function deletePageIfExists(context: APIRequestContext, csrfToken: string, slug: string) {
  const version = await pageVersion(context, slug);
  if (version) {
    await context.delete(`/api/wiki/pages/${slug}?version=${version}`, {
      headers: writeHeaders(csrfToken),
    });
  }
}

test.describe('Phase 5 Wiki CMS API', () => {
  test('CMS writes require admin/owner and CSRF; page create, duplicate slug, update, version conflict, delete and rendered XSS safety are enforced', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const slug = `e2e-wiki-${Date.now()}`;
    const pageInput = {
      sectionKey: 'start',
      slug,
      title: 'E2E Wiki 页面',
      navLabel: 'E2E 页面',
      navShort: 'E2E',
      bodyMd: '## 标题\n\n<script>alert(1)</script>\n\n[坏链接](javascript:alert(1))',
      sortOrder: 50,
    };
    try {
      const initial = await guest.get('/api/wiki/pages');
      expect(initial.status()).toBe(200);
      const initialBody = await initial.json();
      expect(initialBody.sections).toHaveLength(6);
      expect(initialBody.totalPages).toBe(30);

      const unauth = await guest.post('/api/wiki/pages', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: pageInput,
      });
      expect(unauth.status()).toBe(401);
      const forbidden = await user.context.post('/api/wiki/pages', {
        headers: jsonHeaders(user.csrfToken),
        data: pageInput,
      });
      expect(forbidden.status()).toBe(403);
      const noCsrf = await admin.context.post('/api/wiki/pages', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: pageInput,
      });
      expect(noCsrf.status()).toBe(403);
      expect((await noCsrf.json()).error.code).toBe('csrf');

      const invalid = await admin.context.post('/api/wiki/pages', {
        headers: jsonHeaders(admin.csrfToken),
        data: { ...pageInput, slug: 'bad slug', title: '' },
      });
      expect(invalid.status()).toBe(422);
      const invalidBody = await invalid.json();
      expect(invalidBody.error.fields.slug).toBeTruthy();
      expect(invalidBody.error.fields.title).toBeTruthy();

      const created = await admin.context.post('/api/wiki/pages', {
        headers: jsonHeaders(admin.csrfToken),
        data: pageInput,
      });
      expect(created.status()).toBe(201);
      const createdPage = (await created.json()).page;
      expect(createdPage).toMatchObject({ slug, title: pageInput.title, version: 1, is_demo: 0 });
      expect(createdPage.body_md).toBe(pageInput.bodyMd);

      const duplicate = await admin.context.post('/api/wiki/pages', {
        headers: jsonHeaders(admin.csrfToken),
        data: pageInput,
      });
      expect(duplicate.status()).toBe(409);

      const publicHtml = await (await guest.get(`/wiki/${slug}`)).text();
      expect(publicHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(publicHtml).not.toContain('<script>alert(1)</script>');
      expect(publicHtml).not.toContain('href="javascript:');

      const updated = await admin.context.patch(`/api/wiki/pages/${slug}`, {
        headers: jsonHeaders(admin.csrfToken),
        data: { ...pageInput, version: 1, title: 'E2E Wiki 页面 · 已更新' },
      });
      expect(updated.status()).toBe(200);
      expect((await updated.json()).page.version).toBe(2);

      const stale = await admin.context.patch(`/api/wiki/pages/${slug}`, {
        headers: jsonHeaders(admin.csrfToken),
        data: { ...pageInput, version: 1, title: '不应覆盖' },
      });
      expect(stale.status()).toBe(409);
      expect((await stale.json()).error.fields.currentVersion).toBe('2');

      const wrongDelete = await admin.context.delete(`/api/wiki/pages/${slug}?version=1`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(wrongDelete.status()).toBe(409);
      const deleted = await admin.context.delete(`/api/wiki/pages/${slug}?version=2`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(deleted.status()).toBe(200);
      expect((await guest.get(`/api/wiki/pages/${slug}`)).status()).toBe(404);
    } finally {
      await deletePageIfExists(admin.context, admin.csrfToken, slug);
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose()]);
    }
  });

  test('navigation CRUD protects non-empty sections and facility-linked pages cannot be deleted', async () => {
    const admin = await newSession('admin@test.local');
    const key = `e2e-${Date.now().toString(36)}`;
    const slug = `e2e-wiki-nav-${Date.now()}`;
    const pageInput = {
      sectionKey: key,
      slug,
      title: '导航栏目测试页',
      navLabel: '导航测试',
      navShort: '导航',
      bodyMd: '用于验证栏目和页面树同步。',
      sortOrder: 1,
    };
    try {
      const nav = await (await admin.context.get('/api/wiki/nav')).json();
      const baseSections = nav.sections.map((section: Record<string, unknown>) => ({
        key: section.key,
        label: section.label,
        shortLabel: section.short_label,
        tag: section.tag,
        sortOrder: section.sort_order,
      }));
      const withSection = [
        ...baseSections,
        { key, label: 'E2E 栏目', shortLabel: 'E2E', tag: 'E2E', sortOrder: 99 },
      ];
      const added = await admin.context.put('/api/wiki/nav', {
        headers: jsonHeaders(admin.csrfToken),
        data: { sections: withSection },
      });
      expect(added.status()).toBe(200);
      expect((await added.json()).sections.some((section: { key: string }) => section.key === key)).toBe(true);

      const renamedSections = withSection.map((section) =>
        section.key === key
          ? { ...section, label: 'E2E 栏目改名', shortLabel: 'E2E改', tag: 'E2E2', sortOrder: 98 }
          : section,
      );
      const renamed = await admin.context.put('/api/wiki/nav', {
        headers: jsonHeaders(admin.csrfToken),
        data: { sections: renamedSections },
      });
      expect(renamed.status()).toBe(200);
      const renamedBody = await renamed.json();
      const renamedSection = renamedBody.sections.find((section: { key: string }) => section.key === key);
      expect(renamedSection).toMatchObject({ label: 'E2E 栏目改名', short_label: 'E2E改', tag: 'E2E2', sort_order: 98 });
      expect(renamedBody.sections[renamedBody.sections.length - 1].key).toBe(key);

      const created = await admin.context.post('/api/wiki/pages', {
        headers: jsonHeaders(admin.csrfToken),
        data: pageInput,
      });
      expect(created.status()).toBe(201);
      const page = (await created.json()).page;
      expect(page.section_label).toBe('E2E 栏目改名');

      const nonEmptyDelete = await admin.context.put('/api/wiki/nav', {
        headers: jsonHeaders(admin.csrfToken),
        data: { sections: baseSections },
      });
      expect(nonEmptyDelete.status()).toBe(409);

      const facilitiesVersion = await pageVersion(admin.context, 'facilities');
      expect(facilitiesVersion).toBeTruthy();
      const facilityPageDelete = await admin.context.delete(`/api/wiki/pages/facilities?version=${facilitiesVersion}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(facilityPageDelete.status()).toBe(409);

      await deletePageIfExists(admin.context, admin.csrfToken, slug);
      const removed = await admin.context.put('/api/wiki/nav', {
        headers: jsonHeaders(admin.csrfToken),
        data: { sections: baseSections },
      });
      expect(removed.status()).toBe(200);
      expect((await removed.json()).sections.some((section: { key: string }) => section.key === key)).toBe(false);
    } finally {
      await deletePageIfExists(admin.context, admin.csrfToken, slug);
      const current = await (await admin.context.get('/api/wiki/nav')).json();
      if (current.sections.some((section: { key: string }) => section.key === key)) {
        await admin.context.put('/api/wiki/nav', {
          headers: jsonHeaders(admin.csrfToken),
          data: {
            sections: current.sections
              .filter((section: { key: string }) => section.key !== key)
              .map((section: Record<string, unknown>) => ({
                key: section.key,
                label: section.label,
                shortLabel: section.short_label,
                tag: section.tag,
                sortOrder: section.sort_order,
              })),
          },
        });
      }
      await admin.context.dispose();
    }
  });

  test('markdown preview and image upload validate formats/size, keep R2 keys server-side and block deleting referenced images', async () => {
    const guest = await playwrightRequest.newContext({ baseURL });
    const user = await newSession('user@test.local');
    const admin = await newSession('admin@test.local');
    const imageIds: string[] = [];
    const imageUrls: string[] = [];
    const slug = `e2e-wiki-image-${Date.now()}`;
    try {
      const preview = await admin.context.post('/api/wiki/preview', {
        headers: jsonHeaders(admin.csrfToken),
        data: {
          bodyMd: '![本地](/media/wiki/example)\n\n<script>alert(1)</script>\n\n[坏](javascript:alert(1))',
        },
      });
      expect(preview.status()).toBe(200);
      const previewHtml = (await preview.json()).html;
      expect(previewHtml).toContain('<img src="/media/wiki/example"');
      expect(previewHtml).toContain('&lt;script&gt;');
      expect(previewHtml).not.toContain('href="javascript:');

      const unauthorizedPreview = await user.context.post('/api/wiki/preview', {
        headers: jsonHeaders(user.csrfToken),
        data: { bodyMd: 'x' },
      });
      expect(unauthorizedPreview.status()).toBe(403);
      const noCsrfPreview = await admin.context.post('/api/wiki/preview', {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        data: { bodyMd: 'x' },
      });
      expect(noCsrfPreview.status()).toBe(403);

      const uploads: Array<[string, string, Buffer, string, number, number]> = [
        ['sample.png', 'image/png', fixture('sample.png'), 'image/png', 32, 24],
        ['sample.jpg', 'image/jpeg', fixture('sample.jpg'), 'image/jpeg', 32, 24],
        ['sample.webp', 'image/webp', fixture('sample.webp'), 'image/webp', 32, 24],
        ['sample.gif', 'image/gif', makeGif(8, 6), 'image/gif', 8, 6],
      ];
      for (const [name, mimeType, buffer, expectedType, width, height] of uploads) {
        const uploaded = await admin.context.post('/api/wiki/images', {
          headers: writeHeaders(admin.csrfToken),
          multipart: { image: { name, mimeType, buffer } },
        });
        expect(uploaded.status()).toBe(201);
        const body = (await uploaded.json()).image;
        expect(body.contentType).toBe(expectedType);
        expect(body.width).toBe(width);
        expect(body.height).toBe(height);
        expect(body.objectKey).toBeUndefined();
        imageIds.push(body.id);
        imageUrls.push(body.url);
      }

      const media = await guest.get(imageUrls[0]);
      expect(media.status()).toBe(200);
      expect(media.headers()['content-type']).toBe('image/png');
      expect(media.headers()['cache-control']).toContain('max-age=86400');
      const etag = media.headers()['etag'];
      expect(etag).toBeTruthy();
      expect((await guest.get(imageUrls[0], { headers: { 'if-none-match': etag } })).status()).toBe(304);

      const fake = await admin.context.post('/api/wiki/images', {
        headers: writeHeaders(admin.csrfToken),
        multipart: { image: { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not an image') } },
      });
      expect(fake.status()).toBe(415);
      const svg = await admin.context.post('/api/wiki/images', {
        headers: writeHeaders(admin.csrfToken),
        multipart: { image: { name: 'evil.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') } },
      });
      expect(svg.status()).toBe(415);
      const oversized = await admin.context.post('/api/wiki/images', {
        headers: writeHeaders(admin.csrfToken),
        multipart: {
          image: { name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(MAX_WIKI_IMAGE_BYTES + 1, 1) },
        },
      });
      expect(oversized.status()).toBe(413);
      const forbidden = await user.context.post('/api/wiki/images', {
        headers: writeHeaders(user.csrfToken),
        multipart: { image: { name: 'user.png', mimeType: 'image/png', buffer: fixture('sample.png') } },
      });
      expect(forbidden.status()).toBe(403);
      const guestUpload = await guest.post('/api/wiki/images', {
        multipart: { image: { name: 'guest.png', mimeType: 'image/png', buffer: fixture('sample.png') } },
      });
      expect(guestUpload.status()).toBe(401);

      const created = await admin.context.post('/api/wiki/pages', {
        headers: jsonHeaders(admin.csrfToken),
        data: {
          sectionKey: 'start',
          slug,
          title: 'E2E 图片引用页',
          navLabel: '图片引用',
          navShort: '图片',
          bodyMd: `![示例](/media/wiki/${imageIds[0]})`,
          sortOrder: 60,
        },
      });
      expect(created.status()).toBe(201);
      const page = (await created.json()).page;
      const referencedDelete = await admin.context.delete(`/api/wiki/images/${imageIds[0]}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(referencedDelete.status()).toBe(409);

      const deletedPage = await admin.context.delete(`/api/wiki/pages/${slug}?version=${page.version}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(deletedPage.status()).toBe(200);
      const deletedImage = await admin.context.delete(`/api/wiki/images/${imageIds[0]}`, {
        headers: writeHeaders(admin.csrfToken),
      });
      expect(deletedImage.status()).toBe(200);
      expect((await guest.get(imageUrls[0])).status()).toBe(404);
      imageIds.shift();
      imageUrls.shift();
      expect((await guest.get(imageUrls[0])).status()).toBe(200);
      for (const id of [...imageIds]) {
        await admin.context.delete(`/api/wiki/images/${id}`, { headers: writeHeaders(admin.csrfToken) });
      }
      imageIds.length = 0;
    } finally {
      await deletePageIfExists(admin.context, admin.csrfToken, slug);
      for (const id of imageIds) {
        await admin.context.delete(`/api/wiki/images/${id}`, { headers: writeHeaders(admin.csrfToken) });
      }
      await Promise.all([guest.dispose(), user.context.dispose(), admin.context.dispose()]);
    }
  });
});
