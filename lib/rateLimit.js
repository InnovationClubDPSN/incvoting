// lib/rateLimit.js
//
// Minimal in-memory rate limiter for the two API routes. No new
// dependency, no extra Google Sheets calls on the hot path — just a
// Map that tracks recent request timestamps per (route, client key).
//
// IMPORTANT — serverless caveat:
// On Vercel, Next.js route handlers run across multiple, independently
// -scaled instances, and each cold start gets a fresh empty Map. This
// module limits requests *per warm instance*, not globally across the
// whole deployment. That's still useful (it blunts a single burst
// hammering one instance, and warm instances are commonly reused for
// bursts of traffic from the same client), but a determined attacker
// spread across many instances won't be perfectly capped. If you need a
// hard global limit later, swap the Map below for Vercel KV / Upstash
// Redis — the exported functions keep the same signature either way, so
// callers in app/api/*/route.js don't change.

const buckets = new Map(); // key -> array of request timestamps (ms), ascending

// Periodically drop keys with no recent activity so the Map doesn't grow
// forever across a long-lived warm instance.
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, timestamps] of buckets) {
    if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] > SWEEP_INTERVAL_MS) {
      buckets.delete(key);
    }
  }
}

// Best-effort client identifier. Vercel sets x-forwarded-for; falls back
// to a constant so local/dev requests still share one bucket rather than
// throwing. Takes a Web Fetch API `Request` (App Router route handlers
// receive one of these, not Node's `req`).
function clientKey(request) {
  const fwd = request.headers.get('x-forwarded-for') || '';
  const ip = fwd.split(',')[0].trim();
  return ip || 'unknown';
}

// Sliding-window check. Returns { allowed, remaining, retryAfterSeconds }.
//   route      - short string namespacing this limiter from others sharing the Map
//   request    - the Web Fetch API Request (used only to derive the client key)
//   limit      - max requests allowed inside the window
//   windowMs   - window size in milliseconds
function checkRateLimit(route, request, { limit, windowMs }) {
  const now = Date.now();
  sweep(now);

  const key = `${route}:${clientKey(request)}`;
  const windowStart = now - windowMs;

  const existing = buckets.get(key) || [];
  const recent = existing.filter(t => t > windowStart);

  if (recent.length >= limit) {
    const retryAfterMs = recent[0] + windowMs - now;
    buckets.set(key, recent);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }

  recent.push(now);
  buckets.set(key, recent);
  return {
    allowed: true,
    remaining: limit - recent.length,
    retryAfterSeconds: 0,
  };
}

// Convenience helper for use at the top of an app/api/*/route.js handler.
// Returns a Response (429) if the request should be blocked, or `null` if
// it's allowed — so the caller just does:
//
//   const blocked = rateLimited(request, 'vote', { limit: 5, windowMs: 60_000 });
//   if (blocked) return blocked;
//
function rateLimited(request, route, options) {
  const result = checkRateLimit(route, request, options);
  if (!result.allowed) {
    return Response.json(
      {
        status: 'rate_limited',
        message: `Too many requests. Please try again in ${result.retryAfterSeconds}s.`,
        retryAfterSeconds: result.retryAfterSeconds,
      },
      { status: 429, headers: { 'Retry-After': String(result.retryAfterSeconds) } }
    );
  }
  return null;
}

module.exports = { checkRateLimit, rateLimited };
