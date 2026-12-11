/**
 * Request metadata helpers shared by the server actions and the route handlers.
 */

/** Minimal shape satisfied by both Next's `headers()` and `Request.headers`. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Best-effort client IP.
 *
 * Used only for the per-IP send quota, so an approximation is acceptable — but
 * it must never be trusted for an authorization decision.
 */
export function getClientIp(headers: HeaderReader): string | null {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('cf-connecting-ip') ?? headers.get('x-real-ip') ?? null;
}
