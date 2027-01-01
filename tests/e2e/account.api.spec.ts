import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';
import { baseURL } from '../helpers/api-session';

const password = 'StrongPass1';
let counter = 0;

function uniqueId(prefix: string): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

async function newClient(label = 'account'): Promise<APIRequestContext> {
  counter += 1;
  return playwrightRequest.newContext({
    baseURL,
    extraHTTPHeaders: {
      accept: 'application/json',
      'cf-connecting-ip': `${label}-${process.pid}-${Date.now()}-${counter}`,
    },
  });
}

async function registerVerified(client: APIRequestContext) {
  const id = uniqueId('');
  const email = `phase6-${id}@test.local`;
  const username = `p6_${id}`.slice(0, 24);
  const created = await client.post('/api/auth/register', {
    data: { email, username, password },
  });
  expect(created.status()).toBe(201);
  const body = await created.json();
  expect(body.user.emailVerified).toBe(false);
  const verified = await client.post('/api/auth/verify-email', {
    data: { email, code: body.verification.testCode },
  });
  expect(verified.status()).toBe(200);
  return { email, username, password, testCode: body.verification.testCode as string };
}

async function login(client: APIRequestContext, email: string, value = password) {
  return client.post('/api/auth/login', { data: { email, password: value } });
}

test.describe('Phase 6 account flows', () => {
  test('registration requires email verification and verification codes expire after five failures and can be reissued', async () => {
    const client = await newClient('register');
    const id = uniqueId('');
    const email = `phase6-${id}@test.local`;
    const username = `p6_${id}`.slice(0, 24);
    const created = await client.post('/api/auth/register', {
      data: { email, username, password },
    });
    expect(created.status()).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.verification.testCode).toBe('000000');
    expect((await login(client, email)).status()).toBe(403);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await client.post('/api/auth/verify-email', {
        data: { email, code: '111111' },
      });
      expect(wrong.status()).toBe(422);
    }
    const exhausted = await client.post('/api/auth/verify-email', {
      data: { email, code: createdBody.verification.testCode },
    });
    expect(exhausted.status()).toBe(422);

    const resent = await client.post('/api/auth/verify-email/request', { data: { email } });
    expect(resent.status()).toBe(200);
    const resentBody = await resent.json();
    expect(resentBody).toMatchObject({ ok: true, sent: true, testMode: true, testCode: '000000' });

    const verified = await client.post('/api/auth/verify-email', {
      data: { email, code: resentBody.testCode },
    });
    expect(verified.status()).toBe(200);
    const loggedIn = await login(client, email);
    expect(loggedIn.status()).toBe(200);
    expect((await loggedIn.json()).user.emailVerified).toBe(true);
  });

  test('forgot and reset password test-code flow invalidates old password, all sessions and the reset code', async () => {
    const setup = await newClient('setup');
    const account = await registerVerified(setup);
    const first = await newClient('session-one');
    const second = await newClient('session-two');
    expect((await login(first, account.email)).status()).toBe(200);
    expect((await login(second, account.email)).status()).toBe(200);

    const forgot = await first.post('/api/auth/forgot-password', { data: { email: account.email } });
    expect(forgot.status()).toBe(200);
    const forgotBody = await forgot.json();
    expect(forgotBody).toMatchObject({ ok: true, sent: true, testMode: true, testCode: '000000' });

    const reset = await first.post('/api/auth/reset-password', {
      data: { email: account.email, code: forgotBody.testCode, password: 'NewStrongPass2' },
    });
    expect(reset.status()).toBe(200);
    expect((await first.get('/api/auth/me')).status()).toBe(401);
    expect((await second.get('/api/auth/me')).status()).toBe(401);

    const oldLogin = await login(first, account.email);
    expect(oldLogin.status()).toBe(401);
    const newLogin = await login(first, account.email, 'NewStrongPass2');
    expect(newLogin.status()).toBe(200);

    const reuse = await newClient('reset-reuse');
    const reused = await reuse.post('/api/auth/reset-password', {
      data: {
        email: account.email,
        code: forgotBody.testCode,
        password: 'AnotherStrongPass3',
      },
    });
    expect(reused.status()).toBe(422);
    await setup.dispose();
    await first.dispose();
    await second.dispose();
    await reuse.dispose();
  });

  test('username and password changes require the current password, revoke other sessions and keep ownership by user id', async () => {
    const client = await newClient('change');
    const account = await registerVerified(client);
    expect((await login(client, account.email)).status()).toBe(200);
    const me = await client.get('/api/auth/me');
    const meBody = await me.json();
    const original = meBody.user;
    const csrfToken = meBody.csrfToken;
    const headers = { 'x-csrf-token': csrfToken };

    const wrongUsername = await client.post('/api/auth/change-username', {
      headers,
      data: { username: `${account.username}_x`.slice(0, 24), currentPassword: 'WrongPass9' },
    });
    expect(wrongUsername.status()).toBe(403);

    const renamed = await client.post('/api/auth/change-username', {
      headers,
      data: { username: `p6r_${uniqueId('').slice(0, 16)}`.slice(0, 24), currentPassword: password },
    });
    expect(renamed.status()).toBe(200);
    const renamedUser = (await renamed.json()).user;
    expect(renamedUser.id).toBe(original.id);
    expect(renamedUser.username).not.toBe(account.username);

    const postTitle = `Phase 6 ownership ${uniqueId('')}`;
    const createdPost = await client.post('/api/posts', {
      headers,
      form: { title: postTitle, body: 'create before rename' },
    });
    expect(createdPost.status()).toBe(201);
    const postId = (await createdPost.json()).post.id as string;
    const ownedPost = await client.get(`/api/posts/${postId}`);
    expect(ownedPost.status()).toBe(200);
    const ownedPostBody = (await ownedPost.json()).post;
    expect(ownedPostBody.authorId).toBe(original.id);
    expect(ownedPostBody.authorUsername).toBe(renamedUser.username);
    const deletePost = await client.delete(`/api/posts/${postId}`, { headers });
    expect(deletePost.status()).toBe(200);

    const other = await newClient('other-session');
    expect((await login(other, account.email)).status()).toBe(200);

    const changed = await client.post('/api/auth/change-password', {
      headers,
      data: { currentPassword: password, newPassword: 'NewStrongPass2' },
    });
    expect(changed.status()).toBe(200);
    expect((await changed.json()).otherSessionsRevoked).toBe(true);
    expect((await client.get('/api/auth/me')).status()).toBe(200);
    expect((await other.get('/api/auth/me')).status()).toBe(401);
    expect((await login(other, account.email)).status()).toBe(401);
    const relogin = await login(other, account.email, 'NewStrongPass2');
    expect(relogin.status()).toBe(200);
    expect((await relogin.json()).user.username).toBe(renamedUser.username);
    await other.dispose();
    await client.dispose();
  });

  test('verification and password-reset requests are rate limited', async () => {
    const client = await newClient('rate-limit');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await client.post('/api/auth/verify-email/request', {
        data: { email: 'owner@test.local' },
      });
      expect(response.status()).toBe(200);
    }
    const blockedVerify = await client.post('/api/auth/verify-email/request', {
      data: { email: 'owner@test.local' },
    });
    expect(blockedVerify.status()).toBe(429);
    expect((await blockedVerify.json()).error.code).toBe('rate_limited');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await client.post('/api/auth/forgot-password', {
        data: { email: 'owner@test.local' },
      });
      expect(response.status()).toBe(200);
    }
    const blockedForgot = await client.post('/api/auth/forgot-password', {
      data: { email: 'owner@test.local' },
    });
    expect(blockedForgot.status()).toBe(429);
    await client.dispose();
  });

  test('login, registration, verification attempts and reset attempts are rate limited', async () => {
    const loginClient = await newClient('limit-login');
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await loginClient.post('/api/auth/login', {
        data: { email: 'missing-limit@test.local', password: 'WrongPass1' },
      });
      expect(response.status()).toBe(401);
    }
    const blockedLogin = await loginClient.post('/api/auth/login', {
      data: { email: 'missing-limit@test.local', password: 'WrongPass1' },
    });
    expect(blockedLogin.status()).toBe(429);
    expect((await blockedLogin.json()).error.code).toBe('rate_limited');
    await loginClient.dispose();

    const registerClient = await newClient('limit-register');
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await registerClient.post('/api/auth/register', {
        data: {
          email: `blocked-${attempt}@test.local`,
          username: `blocked_${attempt}`,
          password: 'weak',
        },
      });
      expect(response.status()).toBe(422);
    }
    const blockedRegister = await registerClient.post('/api/auth/register', {
      data: { email: 'blocked-final@test.local', username: 'blocked_final', password: 'weak' },
    });
    expect(blockedRegister.status()).toBe(429);
    await registerClient.dispose();

    const verifyClient = await newClient('limit-verify');
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await verifyClient.post('/api/auth/verify-email', {
        data: { email: 'missing-verify@test.local', code: '000000' },
      });
      expect(response.status()).toBe(422);
    }
    const blockedVerify = await verifyClient.post('/api/auth/verify-email', {
      data: { email: 'missing-verify@test.local', code: '000000' },
    });
    expect(blockedVerify.status()).toBe(429);
    await verifyClient.dispose();

    const resetClient = await newClient('limit-reset');
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await resetClient.post('/api/auth/reset-password', {
        data: {
          email: 'missing-reset@test.local',
          code: '000000',
          password: 'StrongPass1',
        },
      });
      expect(response.status()).toBe(422);
    }
    const blockedReset = await resetClient.post('/api/auth/reset-password', {
      data: {
        email: 'missing-reset@test.local',
        code: '000000',
        password: 'StrongPass1',
      },
    });
    expect(blockedReset.status()).toBe(429);
    await resetClient.dispose();
  });

  test('unknown emails receive generic verification and reset responses without a code', async () => {
    const client = await newClient('unknown-email');
    const forgot = await client.post('/api/auth/forgot-password', {
      data: { email: 'no-such-account@test.local' },
    });
    expect(forgot.status()).toBe(200);
    const forgotBody = await forgot.json();
    expect(forgotBody).toMatchObject({ ok: true, sent: true });
    expect(forgotBody).not.toHaveProperty('testCode');

    const resend = await client.post('/api/auth/verify-email/request', {
      data: { email: 'no-such-account@test.local' },
    });
    expect(resend.status()).toBe(200);
    const resendBody = await resend.json();
    expect(resendBody).toMatchObject({ ok: true, sent: true });
    expect(resendBody).not.toHaveProperty('testCode');
    await client.dispose();
  });

  test('login rotates an existing session and invalidates the previous cookie', async () => {
    const client = await newClient('session-rotation');
    expect((await login(client, 'user@test.local', 'McMapTest123')).status()).toBe(200);
    const oldState = await client.storageState();
    expect((await login(client, 'user@test.local', 'McMapTest123')).status()).toBe(200);
    expect((await client.get('/api/auth/me')).status()).toBe(200);

    const stale = await playwrightRequest.newContext({
      baseURL,
      storageState: oldState,
      extraHTTPHeaders: {
        accept: 'application/json',
        'cf-connecting-ip': `stale-session-${Date.now()}-${Math.random()}`,
      },
    });
    expect((await stale.get('/api/auth/me')).status()).toBe(401);
    await stale.dispose();
    await client.dispose();
  });
});
