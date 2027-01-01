import { expect, test } from '@playwright/test';

const password = 'McMapTest123';

async function login(request: import('@playwright/test').APIRequestContext, email: string) {
  return request.post('/api/auth/login', {
    headers: { accept: 'application/json' },
    data: { email, password },
  });
}

test.describe('Phase 1 authentication API', () => {
  test('health reports a reachable database and test mode', async ({ request }) => {
    const response = await request.get('/api/health', { headers: { accept: 'application/json' } });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe('ok');
    expect(body.database).toBe('ok');
    expect(body.testMode).toBe(true);
  });

  test('prepared accounts can log in with their documented roles', async ({ request }) => {
    for (const [email, role] of [
      ['owner@test.local', 'owner'],
      ['admin@test.local', 'admin'],
      ['user@test.local', 'user'],
    ] as const) {
      const response = await login(request, email);
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.user.role).toBe(role);
      const me = await request.get('/api/auth/me', { headers: { accept: 'application/json' } });
      expect(me.status()).toBe(200);
      expect((await me.json()).user.role).toBe(role);
    }
  });

  test('session cookie is HttpOnly, SameSite=Lax and survives requests', async ({ request }) => {
    const response = await login(request, 'user@test.local');
    expect(response.status()).toBe(200);
    const cookies = response.headersArray().filter((header) => header.name.toLowerCase() === 'set-cookie');
    expect(cookies).toHaveLength(1);
    expect(cookies[0].value).toContain('mc_session=');
    expect(cookies[0].value).toContain('HttpOnly');
    expect(cookies[0].value).toContain('SameSite=Lax');
    expect(cookies[0].value).toContain('Path=/');
    const me = await request.get('/api/auth/me', { headers: { accept: 'application/json' } });
    expect(me.status()).toBe(200);
    expect((await me.json()).user.email).toBe('user@test.local');
  });

  test('unauthenticated identity requests receive 401', async ({ request }) => {
    const response = await request.get('/api/auth/me', { headers: { accept: 'application/json' } });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe('unauthorized');
  });

  test('wrong credentials are rejected and do not create a session', async ({ request }) => {
    const response = await request.post('/api/auth/login', {
      headers: { accept: 'application/json' },
      data: { email: 'owner@test.local', password: 'DefinitelyWrong1' },
    });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe('invalid_credentials');
    const me = await request.get('/api/auth/me', { headers: { accept: 'application/json' } });
    expect(me.status()).toBe(401);
  });

  test('registration validates input and permits a new account to log in', async ({ request }) => {
    const unique = Date.now().toString(36);
    const email = `phase1-${unique}@test.local`;
    const username = `p1_${unique}`;
    const weak = await request.post('/api/auth/register', {
      headers: { accept: 'application/json' },
      data: { email: `weak-${unique}@test.local`, username: `weak_${unique}`, password: 'weak' },
    });
    expect(weak.status()).toBe(422);
    expect((await weak.json()).error.fields.password).toBeTruthy();

    const created = await request.post('/api/auth/register', {
      headers: { accept: 'application/json' },
      data: { email, username, password: 'StrongPass1' },
    });
    expect(created.status()).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.user.email).toBe(email);
    expect(createdBody.user.role).toBe('user');
    expect(createdBody.user.emailVerified).toBe(false);
    expect(createdBody.verification).toMatchObject({
      required: true,
      expiresInSeconds: 600,
      testMode: true,
      testCode: '000000',
    });

    const duplicate = await request.post('/api/auth/register', {
      headers: { accept: 'application/json' },
      data: { email, username: `other_${unique}`, password: 'StrongPass1' },
    });
    expect(duplicate.status()).toBe(409);
    expect((await duplicate.json()).error.code).toBe('email_taken');

    const blockedLogin = await request.post('/api/auth/login', {
      headers: { accept: 'application/json' },
      data: { email, password: 'StrongPass1' },
    });
    expect(blockedLogin.status()).toBe(403);
    expect((await blockedLogin.json()).error.code).toBe('email_not_verified');

    const wrongCode = await request.post('/api/auth/verify-email', {
      headers: { accept: 'application/json' },
      data: { email, code: '111111' },
    });
    expect(wrongCode.status()).toBe(422);
    expect((await wrongCode.json()).error.code).toBe('invalid_input');

    const verified = await request.post('/api/auth/verify-email', {
      headers: { accept: 'application/json' },
      data: { email, code: createdBody.verification.testCode },
    });
    expect(verified.status()).toBe(200);
    expect((await verified.json()).verified).toBe(true);

    const loggedIn = await request.post('/api/auth/login', {
      headers: { accept: 'application/json' },
      data: { email, password: 'StrongPass1' },
    });
    expect(loggedIn.status()).toBe(200);
    expect((await loggedIn.json()).user.email).toBe(email);
  });

  test('logout requires CSRF and invalidates the session', async ({ request }) => {
    expect((await login(request, 'owner@test.local')).status()).toBe(200);
    const me = await request.get('/api/auth/me', { headers: { accept: 'application/json' } });
    const { csrfToken } = await me.json();

    const refused = await request.post('/api/auth/logout', {
      headers: { accept: 'application/json' },
      data: {},
    });
    expect(refused.status()).toBe(403);
    expect((await request.get('/api/auth/me', { headers: { accept: 'application/json' } })).status()).toBe(200);

    const logout = await request.post('/api/auth/logout', {
      headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
      data: {},
    });
    expect(logout.status()).toBe(200);
    expect((await request.get('/api/auth/me', { headers: { accept: 'application/json' } })).status()).toBe(401);
  });
});
