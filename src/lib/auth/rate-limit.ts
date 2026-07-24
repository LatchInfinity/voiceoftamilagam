interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

export function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function rateLimitHeaders(key: string): Record<string, string> {
  const bucket = buckets.get(key);
  if (!bucket) return {};
  return {
    "X-RateLimit-Remaining": String(Math.max(0, bucket.count)),
    "X-RateLimit-Reset": String(Math.ceil(bucket.resetAt / 1000)),
  };
}
