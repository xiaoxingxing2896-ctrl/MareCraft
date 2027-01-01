import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  env: {
    TEST_MODE: 'false',
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'MareCraft <noreply@example.test>',
  } as Record<string, string | undefined>,
}));

vi.mock('../../src/lib/env', () => ({
  runtimeEnv: state.env,
  isTestMode: () => state.env.TEST_MODE === 'true',
}));

import { deliverEmail, isEmailConfigured } from '../../src/lib/email';

const message = {
  to: 'player@example.test',
  subject: 'MareCraft test',
  text: 'plain text',
  html: '<p>html</p>',
};

describe('email delivery configuration', () => {
  beforeEach(() => {
    state.env.TEST_MODE = 'false';
    state.env.RESEND_API_KEY = 're_test_key';
    state.env.EMAIL_FROM = 'MareCraft <noreply@example.test>';
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports missing configuration and never pretends a non-test message was sent', async () => {
    delete state.env.RESEND_API_KEY;
    expect(isEmailConfigured()).toBe(false);
    const result = await deliverEmail(message);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toContain('邮件服务未配置');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('skips network delivery only in test mode', async () => {
    state.env.TEST_MODE = 'true';
    delete state.env.RESEND_API_KEY;
    await expect(deliverEmail(message)).resolves.toEqual({ ok: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('posts the message to Resend with the configured from address and secret', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 200 }));
    const result = await deliverEmail(message);
    expect(result).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).authorization).toBe('Bearer re_test_key');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      from: 'MareCraft <noreply@example.test>',
      to: ['player@example.test'],
      subject: 'MareCraft test',
      text: 'plain text',
      html: '<p>html</p>',
    });
  });

  it('surfaces provider and network failures instead of reporting success', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('rejected', { status: 500 }));
    const rejected = await deliverEmail(message);
    expect(rejected.ok).toBe(false);
    expect(rejected.ok ? '' : rejected.message).toContain('邮件发送失败');

    vi.mocked(fetch).mockRejectedValue(new Error('network down'));
    const network = await deliverEmail(message);
    expect(network.ok).toBe(false);
    expect(network.ok ? '' : network.message).toContain('邮件发送失败');
  });
});
