import { runtimeEnv } from './env';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

/**
 * Atomically increments a fixed-window counter in D1. The upsert resets the
 * window and count in one statement, so concurrent requests cannot both read
 * an old count and bypass the limit.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Math.floor(Date.now() / 1000);
  const row = await runtimeEnv.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ? - window_start >= ? THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END
     RETURNING window_start, count`,
  )
    .bind(key, now, now, windowSeconds, now, windowSeconds, now)
    .first<{ window_start: number; count: number }>();
  if (!row) return { allowed: true };
  if (row.count > limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, row.window_start + windowSeconds - now),
    };
  }
  return { allowed: true };
}

/**
 * Cloudflare sets CF-Connecting-IP at the edge. Do not trust an arbitrary
 * X-Forwarded-For header when the worker is reached directly.
 */
export function requestIp(request: Request): string {
  const forwarded = request.headers.get('cf-connecting-ip');
  return (forwarded ?? 'local').trim().slice(0, 80) || 'local';
}
