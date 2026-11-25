/**
 * UUID v4 from the platform's Web Crypto (Node 19+, browsers, Expo with a
 * crypto polyfill). Kept behind a function so callers can inject their own.
 */
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!c?.randomUUID) throw new Error('crypto.randomUUID is not available; pass an id generator explicitly');
  return c.randomUUID();
}
