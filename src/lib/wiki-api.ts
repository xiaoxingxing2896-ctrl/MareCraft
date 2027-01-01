import type { APIContext } from 'astro';
import { hasRole, validateCsrf } from './auth/guards';
import { runtimeEnv } from './env';
import { errorResponse } from './http';

export interface WikiPayload {
  data: Record<string, unknown>;
  token: string;
}

export function requireWikiWriteAccess(context: APIContext, token: string): Response | null {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(context.locals.user.role, ['admin', 'owner'])) {
    return errorResponse(403, 'forbidden', '只有管理员与所有者可以维护 Wiki。');
  }
  if (!validateCsrf(context, token)) {
    return errorResponse(403, 'csrf', '操作已过期，请刷新页面后再试。');
  }
  return null;
}

export async function readWikiPayload(request: Request): Promise<WikiPayload | null> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const body: unknown = await request.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
      return {
        data: body as Record<string, unknown>,
        token: request.headers.get('x-csrf-token') ?? '',
      };
    } catch {
      return null;
    }
  }
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    try {
      const form = await request.formData();
      const data: Record<string, unknown> = {};
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') data[key] = value;
      }
      const formToken = form.get('csrfToken');
      return {
        data,
        token: request.headers.get('x-csrf-token') || (typeof formToken === 'string' ? formToken : ''),
      };
    } catch {
      return null;
    }
  }
  return null;
}

export function pageInputFromData(data: Record<string, unknown>): Record<string, unknown> {
  return {
    sectionKey: data.sectionKey ?? data.section_key,
    slug: data.slug,
    title: data.title,
    navLabel: data.navLabel ?? data.nav_label,
    navShort: data.navShort ?? data.nav_short,
    bodyMd: data.bodyMd ?? data.body_md,
    sortOrder: data.sortOrder ?? data.sort_order,
  };
}

export function sectionInputFromData(data: Record<string, unknown>): Record<string, unknown> {
  return {
    key: data.key,
    label: data.label,
    shortLabel: data.shortLabel ?? data.short_label,
    tag: data.tag,
    sortOrder: data.sortOrder ?? data.sort_order,
  };
}

export async function deleteWikiImageObject(key: string, attempts = 2): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await runtimeEnv.MEDIA.delete(key);
      return true;
    } catch (error) {
      console.error('Wiki image R2 delete failed', { key, attempt: attempt + 1, error });
    }
  }
  return false;
}

