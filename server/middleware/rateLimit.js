/**
 * Simple in-memory sliding-window rate limiter.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 20,
  message = 'Too many requests. Please slow down and try again shortly.',
  keyFn = (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'local'}`),
} = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const key = keyFn(req);
    const now = Date.now();
    const cutoff = now - windowMs;

    const list = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= max) {
      const oldest = list[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retryable: true,
        retryAfterSec,
      });
    }

    list.push(now);
    hits.set(key, list);

    // Prevent unbounded growth on long-running servers
    if (hits.size > 5000) {
      for (const [k, arr] of hits.entries()) {
        if (arr.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }

    return next();
  };
}
