const windowMs = 60_000;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

let lastPurge = Date.now();
function purgeStale() {
  const now = Date.now();
  if (now - lastPurge < 30_000) return;
  lastPurge = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(
  key: string,
  maxRequests: number,
): { allowed: boolean; retryAfter: number } {
  purgeStale();
  const now = Date.now();
  let bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  bucket.count++;
  if (bucket.count > maxRequests) {
    const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
    return { allowed: false, retryAfter };
  }
  return { allowed: true, retryAfter: 0 };
}

export function rateLimitByIp(request: Request, action: string, maxRequests: number) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0].trim() ?? "unknown";
  return rateLimit(`${action}:${ip}`, maxRequests);
}

