import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const baseURL = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:4321';
export const testPassword = 'McMapTest123';
let sessionCounter = 0;

export async function login(context: APIRequestContext, email: string): Promise<string> {
  const response = await context.post('/api/auth/login', {
    headers: { accept: 'application/json' },
    data: { email, password: testPassword },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).csrfToken;
}

export async function newSession(email: string) {
  sessionCounter += 1;
  const context = await playwrightRequest.newContext({
    baseURL,
    extraHTTPHeaders: {
      accept: 'application/json',
      'cf-connecting-ip': `e2e-${process.pid}-${Date.now()}-${sessionCounter}`,
    },
  });
  const csrfToken = await login(context, email);
  return { context, csrfToken };
}

export function writeHeaders(csrfToken: string) {
  return {
    accept: 'application/json',
    'x-csrf-token': csrfToken,
  };
}

export function fixture(name: 'sample.png' | 'sample.jpg' | 'sample.webp'): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

export function multiFileForm(
  fields: Record<string, string>,
  files: Array<{ name: string; mimeType: string; buffer: Buffer }>,
): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  for (const file of files) {
    form.append('photos', new File([new Uint8Array(file.buffer)], file.name, { type: file.mimeType }));
  }
  return form;
}
