interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();
const MAX_BUCKETS = 100_000;
const SWEEP_EVERY_CALLS = 500;
let callsSinceSweep = 0;

function sweepBuckets(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Still too many live buckets: drop the oldest (Map keeps insertion order), down to
  // 90% of the cap so a full sweep doesn't rerun on every following call.
  if (buckets.size > MAX_BUCKETS) {
    let excess = buckets.size - Math.floor(MAX_BUCKETS * 0.9);
    for (const key of buckets.keys()) {
      if (excess-- <= 0) break;
      buckets.delete(key);
    }
  }
}

export function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (++callsSinceSweep >= SWEEP_EVERY_CALLS || buckets.size > MAX_BUCKETS) {
    callsSinceSweep = 0;
    sweepBuckets(now);
  }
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
