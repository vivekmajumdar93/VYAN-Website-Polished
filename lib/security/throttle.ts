// Best-effort per-instance throttle (resets on cold start and is not shared
// across server instances). It slows abuse of public forms; it is not a hard limit.
const hits = new Map<string, number[]>();

export function tooMany(key: string, max = 5, windowMs = 60 * 60 * 1000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function clientIp(headers: Headers): string {
  return (headers.get('x-forwarded-for') || headers.get('x-real-ip') || 'unknown').split(',')[0].trim();
}
