import { env } from 'cloudflare:workers';

export const runtimeEnv: Env = env;

export function isTestMode(): boolean {
  return runtimeEnv.TEST_MODE === 'true';
}

export function testInitPassword(): string {
  return runtimeEnv.TEST_INIT_PASSWORD || 'McMapTest123';
}

