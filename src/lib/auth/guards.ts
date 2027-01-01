import type { APIContext } from 'astro';
import type { Role } from './types';
import { constantTimeEqual } from './session';

export function hasRole(current: Role | undefined, allowed: Role[]): boolean {
  return current !== undefined && allowed.includes(current);
}

export function csrfTokenFromRequest(request: Request, fields?: Record<string, string | File>): string {
  const header = request.headers.get('x-csrf-token');
  if (header) return header;
  const value = fields?.csrfToken;
  return typeof value === 'string' ? value : '';
}

export function validateCsrf(context: APIContext, token: string): boolean {
  const session = context.locals.session;
  return Boolean(session && token && constantTimeEqual(session.csrfToken, token));
}
