import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import type { MiddlewareHandler } from 'hono';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves the Expo web export (apps/mobile/dist) from the API server, so the
 * jury gets one HTTPS address for the site and /sync.
 *
 * - Only GET and HEAD; everything else (POST /sync) passes through.
 * - expo-router static export writes /today as today.html: "/x" tries
 *   x, x.html, x/index.html. Unknown paths get +not-found.html with 404.
 * - The path is decoded once and must stay inside the dist folder.
 * - Hashed bundles under /_expo/static are cached for a year, HTML never.
 */
export function serveWebExport(distDir: string): MiddlewareHandler {
  const root = normalize(distDir);
  const inside = (p: string) => p === root || p.startsWith(root + sep);
  const isFile = (p: string) => inside(p) && existsSync(p) && statSync(p).isFile();

  return async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();

    let path: string;
    try {
      path = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.text('Bad request', 400);
    }
    if (path.includes('\0') || path.split('/').includes('..')) return c.text('Not found', 404);

    const base = normalize(join(root, path));
    const candidates = path.endsWith('/') ? [join(base, 'index.html')] : [base, `${base}.html`, join(base, 'index.html')];
    const file = candidates.find(isFile);
    const notFound = join(root, '+not-found.html');
    const target = file ?? (isFile(notFound) ? notFound : undefined);
    if (!target) return next();

    const type = TYPES[extname(target)] ?? 'application/octet-stream';
    const cache = path.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    const headers = { 'Content-Type': type, 'Cache-Control': cache };
    const status = file ? 200 : 404;
    if (c.req.method === 'HEAD') return c.body(null, status, headers);
    return c.body(new Uint8Array(readFileSync(target)), status, headers);
  };
}
