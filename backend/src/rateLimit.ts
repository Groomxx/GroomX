type RateLimitWindow = {
  expiresAt: number;
  count: number;
};

const rateLimitWindows = new Map<string, RateLimitWindow>();
const maxRateLimitKeys = 10_000;

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export function consumeRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  let window = rateLimitWindows.get(key);
  if (!window || window.expiresAt <= now) {
    if (!window && rateLimitWindows.size >= maxRateLimitKeys) {
      for (const [storedKey, storedWindow] of rateLimitWindows) {
        if (storedWindow.expiresAt <= now) {
          rateLimitWindows.delete(storedKey);
        }
      }
    }

    if (!window && rateLimitWindows.size >= maxRateLimitKeys) {
      return { allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) };
    }

    window = { expiresAt: now + windowMs, count: 0 };
    rateLimitWindows.set(key, window);
  }

  if (window.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((window.expiresAt - now) / 1000)),
    };
  }

  window.count += 1;
  return { allowed: true };
}
