import { runtimeEnv } from './env';
import {
  escapeLike,
  isValidWikiSlug,
  validateWikiSection,
  type WikiPageInput,
  type WikiSectionInput,
} from './wiki-validation';

export interface WikiSection {
  key: string;
  label: string;
  short_label: string;
  tag: string;
  sort_order: number;
}

export interface WikiPage {
  id: string;
  section_key: string;
  slug: string;
  title: string;
  nav_label: string;
  nav_short: string;
  body_md: string;
  version: number;
  is_demo: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface WikiPageWithSection extends WikiPage {
  section_label: string;
  section_short: string;
  section_sort: number;
}

export interface WikiTreeSection extends WikiSection {
  pages: WikiPage[];
}

export interface FacilityRow {
  id: string;
  code: string;
  name: string;
  page_slug: string;
  region: string;
  x: number | null;
  y: number | null;
  z: number | null;
  status: 'open' | 'wip' | 'todo';
  output: string;
  manager: string;
  note: string;
  map_x: number | null;
  map_y: number | null;
  sort_order: number;
  is_demo: number;
}

export interface WikiImageRow {
  id: string;
  object_key: string;
  filename: string;
  content_type: string;
  width: number;
  height: number;
  byte_size: number;
  etag: string;
  uploaded_by: string | null;
  is_demo: number;
  created_at: string;
}

const PAGE_COLUMNS = `id, section_key, slug, title, nav_label, nav_short, body_md, version, is_demo,
                      sort_order, created_at, updated_at`;

export async function getWikiTree(): Promise<WikiTreeSection[]> {
  const sections = await runtimeEnv.DB.prepare(
    'SELECT key, label, short_label, tag, sort_order FROM wiki_sections ORDER BY sort_order ASC, key ASC',
  ).all<WikiSection>();
  const pages = await runtimeEnv.DB.prepare(
    `SELECT ${PAGE_COLUMNS} FROM wiki_pages ORDER BY sort_order ASC, created_at ASC, slug ASC`,
  ).all<WikiPage>();
  const grouped = new Map<string, WikiPage[]>();
  for (const page of pages.results ?? []) {
    const list = grouped.get(page.section_key) ?? [];
    list.push(page);
    grouped.set(page.section_key, list);
  }
  return (sections.results ?? []).map((section) => ({
    ...section,
    pages: grouped.get(section.key) ?? [],
  }));
}

export async function findWikiPage(slug: string): Promise<WikiPageWithSection | null> {
  if (!isValidWikiSlug(slug)) return null;
  return runtimeEnv.DB.prepare(
    `SELECT p.id, p.section_key, p.slug, p.title, p.nav_label, p.nav_short, p.body_md, p.version,
            p.is_demo, p.sort_order, p.created_at, p.updated_at,
            s.label AS section_label, s.short_label AS section_short, s.sort_order AS section_sort
     FROM wiki_pages p
     JOIN wiki_sections s ON s.key = p.section_key
     WHERE p.slug = ?`,
  )
    .bind(slug)
    .first<WikiPageWithSection>();
}

export async function listWikiImages(): Promise<WikiImageRow[]> {
  const result = await runtimeEnv.DB.prepare(
    'SELECT id, object_key, filename, content_type, width, height, byte_size, etag, uploaded_by, is_demo, created_at FROM wiki_images ORDER BY created_at DESC, id DESC',
  ).all<WikiImageRow>();
  return result.results ?? [];
}

export async function findWikiImage(id: string): Promise<WikiImageRow | null> {
  return runtimeEnv.DB.prepare(
    'SELECT id, object_key, filename, content_type, width, height, byte_size, etag, uploaded_by, is_demo, created_at FROM wiki_images WHERE id = ?',
  )
    .bind(id)
    .first<WikiImageRow>();
}

export async function isWikiImageReferenced(id: string): Promise<boolean> {
  const row = await runtimeEnv.DB.prepare(
    `SELECT 1 AS found FROM wiki_pages WHERE body_md LIKE ? ESCAPE '\\' LIMIT 1`,
  )
    .bind(`%/media/wiki/${id}%`)
    .first<{ found: number }>();
  return Boolean(row);
}

export async function conflictCount(target: { sectionKey?: string; pageSlug?: string }): Promise<{ pages: number; references: number }> {
  const pages = target.sectionKey
    ? await runtimeEnv.DB.prepare('SELECT COUNT(*) AS total FROM wiki_pages WHERE section_key = ?')
        .bind(target.sectionKey)
        .first<{ total: number }>()
    : { total: 0 };
  const references = target.pageSlug
    ? await runtimeEnv.DB.prepare('SELECT COUNT(*) AS total FROM facilities WHERE page_slug = ?')
        .bind(target.pageSlug)
        .first<{ total: number }>()
    : { total: 0 };
  return { pages: pages?.total ?? 0, references: references?.total ?? 0 };
}

export async function createWikiPage(input: WikiPageInput): Promise<{ ok: true; page: WikiPage } | { ok: false; reason: 'duplicate' | 'section' }> {
  const section = await runtimeEnv.DB.prepare('SELECT key FROM wiki_sections WHERE key = ?')
    .bind(input.sectionKey)
    .first<{ key: string }>();
  if (!section) return { ok: false, reason: 'section' };
  const existing = await runtimeEnv.DB.prepare('SELECT id FROM wiki_pages WHERE slug = ?')
    .bind(input.slug)
    .first<{ id: string }>();
  if (existing) return { ok: false, reason: 'duplicate' };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await runtimeEnv.DB.prepare(
      `INSERT INTO wiki_pages
         (id, section_key, slug, title, nav_label, nav_short, body_md, version, is_demo, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
    )
      .bind(
        id,
        input.sectionKey,
        input.slug,
        input.title,
        input.navLabel,
        input.navShort,
        input.bodyMd,
        input.sortOrder,
        now,
        now,
      )
      .run();
  } catch (error) {
    console.error('Wiki page create conflicted', error);
    return { ok: false, reason: 'duplicate' };
  }
  const page = await findWikiPage(input.slug);
  if (!page) throw new Error('Created wiki page could not be read back.');
  return { ok: true, page };
}

export async function updateWikiPage(
  slug: string,
  input: WikiPageInput,
  expectedVersion: number,
): Promise<{ status: 'ok'; page: WikiPageWithSection } | { status: 'conflict' | 'not_found'; currentVersion?: number }> {
  const existing = await findWikiPage(slug);
  if (!existing) return { status: 'not_found' };
  if (existing.version !== expectedVersion) return { status: 'conflict', currentVersion: existing.version };
  if (slug !== input.slug) return { status: 'conflict', currentVersion: existing.version };
  const section = await runtimeEnv.DB.prepare('SELECT key FROM wiki_sections WHERE key = ?')
    .bind(input.sectionKey)
    .first<{ key: string }>();
  if (!section) return { status: 'not_found' };

  const result = await runtimeEnv.DB.prepare(
    `UPDATE wiki_pages
     SET section_key = ?, title = ?, nav_label = ?, nav_short = ?, body_md = ?,
         sort_order = ?, version = version + 1, updated_at = ?
     WHERE slug = ? AND version = ?`,
  )
    .bind(
      input.sectionKey,
      input.title,
      input.navLabel,
      input.navShort,
      input.bodyMd,
      input.sortOrder,
      new Date().toISOString(),
      slug,
      expectedVersion,
    )
    .run();
  if (!result.meta.changes) {
    const latest = await findWikiPage(slug);
    return { status: 'conflict', currentVersion: latest?.version };
  }
  const page = await findWikiPage(slug);
  if (!page) return { status: 'not_found' };
  return { status: 'ok', page };
}

export async function deleteWikiPage(
  slug: string,
  expectedVersion: number,
): Promise<{ status: 'ok' } | { status: 'conflict' | 'not_found'; currentVersion?: number }> {
  const existing = await findWikiPage(slug);
  if (!existing) return { status: 'not_found' };
  if (existing.version !== expectedVersion) return { status: 'conflict', currentVersion: existing.version };
  const result = await runtimeEnv.DB.prepare('DELETE FROM wiki_pages WHERE slug = ? AND version = ?')
    .bind(slug, expectedVersion)
    .run();
  if (!result.meta.changes) {
    const latest = await findWikiPage(slug);
    return { status: 'conflict', currentVersion: latest?.version };
  }
  return { status: 'ok' };
}

export async function saveWikiSections(
  inputSections: WikiSectionInput[],
): Promise<{ status: 'ok'; sections: WikiSection[] } | { status: 'invalid' | 'conflict'; errors?: string[] }> {
  const validated: WikiSectionInput[] = [];
  const keys = new Set<string>();
  for (const input of inputSections) {
    const validation = validateWikiSection(input);
    if (!validation.value) return { status: 'invalid', errors: Object.values(validation.errors) };
    if (keys.has(validation.value.key)) return { status: 'invalid', errors: ['栏目 key 不能重复。'] };
    keys.add(validation.value.key);
    validated.push(validation.value);
  }
  const existing = await runtimeEnv.DB.prepare('SELECT key FROM wiki_sections').all<{ key: string }>();
  const existingKeys = (existing.results ?? []).map((row) => row.key);
  for (const key of existingKeys) {
    if (!keys.has(key)) {
      const count = await conflictCount({ sectionKey: key });
      if (count.pages > 0) return { status: 'conflict', errors: [`栏目 ${key} 仍有页面，不能删除。`] };
    }
  }
  const statements = validated.map((section) =>
    runtimeEnv.DB.prepare(
      `INSERT INTO wiki_sections (key, label, short_label, tag, sort_order)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET label = excluded.label, short_label = excluded.short_label,
         tag = excluded.tag, sort_order = excluded.sort_order`,
    ).bind(section.key, section.label, section.shortLabel, section.tag, section.sortOrder),
  );
  for (const key of existingKeys) {
    if (!keys.has(key)) {
      statements.push(runtimeEnv.DB.prepare('DELETE FROM wiki_sections WHERE key = ?').bind(key));
    }
  }
  await runtimeEnv.DB.batch(statements);
  const sections = await runtimeEnv.DB.prepare(
    'SELECT key, label, short_label, tag, sort_order FROM wiki_sections ORDER BY sort_order ASC, key ASC',
  ).all<WikiSection>();
  return { status: 'ok', sections: sections.results ?? [] };
}

export async function searchWiki(query: string, limit = 30): Promise<{
  pages: WikiPageWithSection[];
  facilities: FacilityRow[];
}> {
  const trimmed = query.trim();
  if (!trimmed) return { pages: [], facilities: [] };
  const pattern = `%${escapeLike(trimmed)}%`;
  const pages = await runtimeEnv.DB.prepare(
    `SELECT p.id, p.section_key, p.slug, p.title, p.nav_label, p.nav_short, p.body_md, p.version,
            p.is_demo, p.sort_order, p.created_at, p.updated_at,
            s.label AS section_label, s.short_label AS section_short, s.sort_order AS section_sort
     FROM wiki_pages p
     JOIN wiki_sections s ON s.key = p.section_key
     WHERE p.title LIKE ? ESCAPE '\\' OR p.nav_label LIKE ? ESCAPE '\\' OR p.body_md LIKE ? ESCAPE '\\'
     ORDER BY s.sort_order ASC, p.sort_order ASC, p.slug ASC
     LIMIT ?`,
  )
    .bind(pattern, pattern, pattern, limit)
    .all<WikiPageWithSection>();
  const facilities = await runtimeEnv.DB.prepare(
    `SELECT id, code, name, page_slug, region, x, y, z, status, output, manager, note, map_x, map_y, sort_order, is_demo
     FROM facilities
     WHERE code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR region LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\'
     ORDER BY sort_order ASC LIMIT ?`,
  )
    .bind(pattern, pattern, pattern, pattern, limit)
    .all<FacilityRow>();
  return { pages: pages.results ?? [], facilities: facilities.results ?? [] };
}

export async function listFacilities(filters: { status?: string; q?: string } = {}): Promise<FacilityRow[]> {
  const clauses: string[] = [];
  const bindings: string[] = [];
  if (filters.status && ['open', 'wip', 'todo'].includes(filters.status)) {
    clauses.push('status = ?');
    bindings.push(filters.status);
  }
  if (filters.q && filters.q.trim()) {
    clauses.push("(code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR region LIKE ? ESCAPE '\\')");
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    bindings.push(pattern, pattern, pattern);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const result = await runtimeEnv.DB.prepare(
    `SELECT id, code, name, page_slug, region, x, y, z, status, output, manager, note, map_x, map_y, sort_order, is_demo
     FROM facilities ${where} ORDER BY sort_order ASC, code ASC`,
  )
    .bind(...bindings)
    .all<FacilityRow>();
  return result.results ?? [];
}

export async function getFacilityByPageSlug(slug: string): Promise<FacilityRow | null> {
  return runtimeEnv.DB.prepare(
    `SELECT id, code, name, page_slug, region, x, y, z, status, output, manager, note, map_x, map_y, sort_order, is_demo
     FROM facilities WHERE page_slug = ? LIMIT 1`,
  )
    .bind(slug)
    .first<FacilityRow>();
}

