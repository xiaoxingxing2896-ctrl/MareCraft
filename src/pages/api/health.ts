import type { APIRoute } from 'astro';
import { runtimeEnv, isTestMode } from '../../lib/env';
import { json } from '../../lib/http';

export const GET: APIRoute = async () => {
  try {
    await runtimeEnv.DB.prepare('SELECT 1 AS ok').first();
    return json({
      status: 'ok',
      database: 'ok',
      testMode: isTestMode(),
      time: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Health check failed', error);
    return json(
      { status: 'error', database: 'error', time: new Date().toISOString() },
      503,
    );
  }
};

