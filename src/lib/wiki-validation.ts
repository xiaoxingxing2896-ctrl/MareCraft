export const MAX_WIKI_TITLE = 120;
export const MAX_WIKI_NAV = 60;
export const MAX_WIKI_NAV_SHORT = 30;
export const MAX_WIKI_BODY = 50000;
export const MAX_WIKI_IMAGE_BYTES = 4 * 1024 * 1024;
export const WIKI_PAGE_SIZE = 6;

export const WIKI_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const WIKI_SECTION_KEY_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;
export const WIKI_IMAGE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export interface WikiPageInput {
  sectionKey: string;
  slug: string;
  title: string;
  navLabel: string;
  navShort: string;
  bodyMd: string;
  sortOrder: number;
}

export interface WikiSectionInput {
  key: string;
  label: string;
  shortLabel: string;
  tag: string;
  sortOrder: number;
}

export interface WikiValidation<T> {
  value?: T;
  errors: Record<string, string>;
}

function text(
  input: Record<string, unknown>,
  key: string,
  label: string,
  max: number,
  errors: Record<string, string>,
  required = true,
): string {
  const value = input[key];
  if (typeof value !== 'string') {
    errors[key] = `${label}必须是文本。`;
    return '';
  }
  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    errors[key] = `${label}不能为空。`;
    return '';
  }
  if (Array.from(trimmed).length > max) {
    errors[key] = `${label}最多 ${max} 个字符。`;
    return '';
  }
  return trimmed;
}

function integerInRange(
  input: Record<string, unknown>,
  key: string,
  label: string,
  min: number,
  max: number,
  errors: Record<string, string>,
  fallback = 0,
): number {
  const raw = input[key];
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    errors[key] = `${label}必须是 ${min} 到 ${max} 的整数。`;
    return fallback;
  }
  return value;
}

export function isValidWikiSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 80 && WIKI_SLUG_PATTERN.test(value);
}

export function isValidWikiSectionKey(value: string): boolean {
  return WIKI_SECTION_KEY_PATTERN.test(value);
}

export function validateWikiPageInput(input: unknown): WikiValidation<WikiPageInput> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: { form: '页面参数格式错误。' } };
  }
  const record = input as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const sectionKey = text(record, 'sectionKey', '栏目', 32, errors);
  if (sectionKey && !isValidWikiSectionKey(sectionKey)) errors.sectionKey = '栏目 key 只能使用小写字母、数字与连字符。';
  const slug = text(record, 'slug', '页面 slug', 80, errors);
  if (slug && !isValidWikiSlug(slug)) errors.slug = 'slug 只能使用小写字母、数字与单个连字符。';
  const title = text(record, 'title', '标题', MAX_WIKI_TITLE, errors);
  const navLabel = text(record, 'navLabel', '导航名称', MAX_WIKI_NAV, errors);
  const navShort = text(record, 'navShort', '导航短名', MAX_WIKI_NAV_SHORT, errors, false);
  const bodyValue = record.bodyMd;
  let bodyMd = '';
  if (typeof bodyValue !== 'string') errors.bodyMd = '正文必须是 Markdown 文本。';
  else if (bodyValue.length === 0) errors.bodyMd = '正文不能为空。';
  else if (bodyValue.length > MAX_WIKI_BODY) errors.bodyMd = `正文最多 ${MAX_WIKI_BODY} 个字符。`;
  else bodyMd = bodyValue;
  const sortOrder = integerInRange(record, 'sortOrder', '排序', -1000, 1000, errors);
  if (Object.keys(errors).length > 0) return { errors };
  return { errors, value: { sectionKey, slug, title, navLabel, navShort, bodyMd, sortOrder } };
}

export function validateWikiSection(input: unknown): WikiValidation<WikiSectionInput> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: { form: '栏目参数格式错误。' } };
  }
  const record = input as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const key = text(record, 'key', '栏目 key', 32, errors);
  if (key && !isValidWikiSectionKey(key)) errors.key = '栏目 key 只能使用小写字母、数字与连字符。';
  const label = text(record, 'label', '栏目显示名', MAX_WIKI_NAV, errors);
  const shortLabel = text(record, 'shortLabel', '栏目短名', MAX_WIKI_NAV_SHORT, errors, false);
  const tag = text(record, 'tag', '栏目标签', MAX_WIKI_NAV_SHORT, errors, false);
  const sortOrder = integerInRange(record, 'sortOrder', '栏目排序', -1000, 1000, errors);
  if (Object.keys(errors).length > 0) return { errors };
  return { errors, value: { key, label, shortLabel, tag, sortOrder } };
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

