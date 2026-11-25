import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectFiles, renderServiceWorker } from '../scripts/build-sw.mjs';

const template = readFileSync(new URL('../pwa/sw.template.js', import.meta.url), 'utf8');
const ORIGIN = 'https://app.test';

const html = (text: string) => `${text}<script src="/_expo/static/js/web/entry-abc.js"></script>`;

function makeDist(files: Record<string, string> = {}): string {
  const dist = mkdtempSync(join(tmpdir(), 'sw-dist-'));
  const all: Record<string, string> = {
    'index.html': html('home'),
    'today.html': html('today'),
    'session.html': html('session'),
    '+not-found.html': '404',
    '_sitemap.html': 'map',
    '(tabs)/learning.html': 'copy',
    'manifest.webmanifest': '{}',
    'icons/icon-192.png': 'png',
    'sw.js': 'old worker',
    '_expo/static/js/web/entry-abc.js': 'entry',
    '_expo/static/js/web/session-def.js': 'session code',
    'assets/__node_modules/icons/Font.123.ttf': 'font',
    'assets/__node_modules/expo-router/arrow.png': 'debug image',
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), text);
  }
  return dist;
}

const versionOf = (sw: string) => /VERSION = '(\w+)'/.exec(sw)?.[1];

describe('build-sw: what goes on the device', () => {
  it('takes every screen, bundle and font, and nothing of the router internals', () => {
    const { pages, hashed } = collectFiles(makeDist());
    expect(pages.map((p) => p.url).sort()).toEqual(['/', '/icons/icon-192.png', '/manifest.webmanifest', '/session', '/today']);
    expect(hashed).toEqual([
      '/_expo/static/js/web/entry-abc.js',
      '/_expo/static/js/web/session-def.js',
      '/assets/__node_modules/icons/Font.123.ttf',
    ]);
  });

  it('gives a new version when a page or the bundle list changes, the same one otherwise', () => {
    const base = versionOf(renderServiceWorker(makeDist(), template));
    expect(base).toMatch(/^[0-9a-f]{12}$/);
    expect(versionOf(renderServiceWorker(makeDist(), template))).toBe(base);
    expect(versionOf(renderServiceWorker(makeDist({ 'today.html': html('changed') }), template))).not.toBe(base);
    expect(versionOf(renderServiceWorker(makeDist({ '_expo/static/js/web/new-1.js': 'x' }), template))).not.toBe(base);
  });

  it('refuses an empty export', () => {
    expect(() => renderServiceWorker(mkdtempSync(join(tmpdir(), 'empty-')), template)).toThrow(/No web export/);
  });

  it('refuses a page that loads no bundle (it would be a blank screen)', () => {
    expect(() => renderServiceWorker(makeDist({ 'today.html': '<p>empty</p>' }), template)).toThrow(/today.html loads no bundle/);
  });
});

interface FakeRequest {
  url: string;
  method: string;
  mode: string;
}
type Handler = (event: { request?: FakeRequest; waitUntil: (p: Promise<unknown>) => void; respondWith: (p: Promise<Response>) => void }) => void;

/** Cache Storage shared between two versions of the worker, as in a browser. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, string>>();
  private url = (r: string | FakeRequest) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href;
  private find = (name: string, r: string | FakeRequest) => {
    const hit = this.stores.get(name)?.get(this.url(r));
    return hit === undefined ? undefined : new Response(hit);
  };
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
    const store = this.stores.get(name)!;
    return {
      match: async (r: string | FakeRequest) => this.find(name, r),
      put: async (r: string | FakeRequest, res: Response) => void store.set(this.url(r), await res.text()),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (r: FakeRequest) => store.delete(this.url(r)),
    };
  }
  async match(r: string | FakeRequest) {
    for (const name of this.stores.keys()) {
      const hit = this.find(name, r);
      if (hit) return hit;
    }
    return undefined;
  }
  keys = async () => [...this.stores.keys()];
  delete = async (name: string) => this.stores.delete(name);
}

function startWorker(dist: string, caches = new FakeCaches()) {
  const handlers: Record<string, Handler> = {};
  const net = { mode: 'on' as 'on' | 'off' | 'hang', requests: [] as string[], failing: new Set<string>() };
  const self = {
    location: { origin: ORIGIN },
    navigator: { onLine: true },
    clients: { claim: async () => undefined },
    skipped: 0,
    skipWaiting: async () => void self.skipped++,
    addEventListener: (type: string, fn: Handler) => void (handlers[type] = fn),
  };
  const fetchFake = async (r: string | FakeRequest): Promise<Response> => {
    const path = new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
    net.requests.push(path);
    if (net.mode === 'hang') return new Promise(() => undefined);
    if (net.mode === 'off' || net.failing.has(path)) throw new TypeError('Failed to fetch');
    return new Response(`network ${path}`);
  };
  runInNewContext(renderServiceWorker(dist, template), { self, caches, fetch: fetchFake, Response, URL, setTimeout, clearTimeout });

  const lifecycle = async (type: 'install' | 'activate') => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]!({ waitUntil: (p) => void (work = p), respondWith: () => undefined });
    await work;
  };
  /** The worker's answer, or null when it leaves the request to the browser. */
  const get = (path: string, opts: Partial<FakeRequest> = {}): Promise<string> | null => {
    let answer: Promise<Response> | null = null;
    handlers.fetch!({
      request: { url: new URL(path, ORIGIN).href, method: 'GET', mode: 'no-cors', ...opts },
      waitUntil: () => undefined,
      respondWith: (p) => void (answer = p),
    });
    return answer === null ? null : (answer as Promise<Response>).then((r) => r.text());
  };
  const open = (path: string) => get(path, { mode: 'navigate' });
  const boot = async () => {
    await lifecycle('install');
    await lifecycle('activate');
  };
  return { net, self, caches, lifecycle, boot, get, open };
}

describe('service worker', () => {
  afterEach(() => vi.useRealTimers());

  it('after one visit every screen and bundle opens with no network, even ones never opened before', async () => {
    const sw = startWorker(makeDist());
    await sw.boot();
    sw.net.mode = 'off';
    expect(await sw.open('/session?mode=lesson')).toBe('network /session');
    expect(await sw.open('/today/')).toBe('network /today');
    expect(await sw.open('/')).toBe('network /');
    expect(await sw.get('/_expo/static/js/web/session-def.js')).toBe('network /_expo/static/js/web/session-def.js');
    expect(await sw.get('/manifest.webmanifest')).toBe('network /manifest.webmanifest');
  });

  it('opens the home page for an unknown address offline', async () => {
    const sw = startWorker(makeDist());
    await sw.boot();
    sw.net.mode = 'off';
    expect(await sw.open('/no-such-page')).toBe('network /');
  });

  it('does not wait for the network when the device says it is offline', async () => {
    const sw = startWorker(makeDist());
    await sw.boot();
    sw.net.mode = 'hang';
    sw.self.navigator.onLine = false;
    expect(await sw.open('/today')).toBe('network /today');
  });

  it('falls back to the saved page when the network hangs', async () => {
    const sw = startWorker(makeDist());
    await sw.boot();
    sw.net.mode = 'hang';
    vi.useFakeTimers();
    const answer = sw.open('/today');
    await vi.advanceTimersByTimeAsync(2500);
    expect(await answer).toBe('network /today');
  });

  it('never touches the API, other origins or non-GET requests', async () => {
    const sw = startWorker(makeDist());
    await sw.boot();
    expect(sw.get('/sync', { method: 'POST' })).toBeNull();
    expect(sw.get('/health')).toBeNull();
    expect(sw.open('/health')).toBeNull();
    expect(sw.get('/today', { method: 'POST' })).toBeNull();
    expect(sw.get('https://other.test/_expo/static/a.js')).toBeNull();
  });

  it('an interrupted download continues on the next visit instead of starting over', async () => {
    const dist = makeDist();
    const sw = startWorker(dist);
    sw.net.failing.add('/session');
    await expect(sw.lifecycle('install')).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    const retry = startWorker(dist, sw.caches);
    await retry.boot();
    expect(retry.net.requests).toContain('/session');
    expect(retry.net.requests).not.toContain('/_expo/static/js/web/entry-abc.js');
  });

  it('an update downloads only changed bundles and takes over at once', async () => {
    const old = startWorker(makeDist());
    await old.boot();
    const next = startWorker(makeDist({ '_expo/static/js/web/session-new.js': 'v2', 'today.html': html('v2') }), old.caches);
    await next.lifecycle('install');
    expect(next.net.requests.filter((p) => p.startsWith('/_expo/'))).toEqual(['/_expo/static/js/web/session-new.js']);
    expect(next.self.skipped).toBe(1);
    await next.lifecycle('activate');
    expect((await old.caches.keys()).filter((n) => n.startsWith('orleu-pages-'))).toHaveLength(1);
  });

  it('does not take over while the download is incomplete', async () => {
    const sw = startWorker(makeDist());
    sw.net.failing.add('/session');
    await expect(sw.lifecycle('install')).rejects.toThrow();
    expect(sw.self.skipped).toBe(0);
  });

  it('keeps the bundles of the previous build for open tabs and drops older ones', async () => {
    const bundle = (n: number) => `/_expo/static/js/web/only-${n}.js`;
    const build = (n: number) => makeDist({ [bundle(n).slice(1)]: `v${n}` });
    const first = startWorker(build(1));
    await first.boot();
    const kept = async () => (await Promise.all([1, 2, 3].map((n) => first.caches.match(bundle(n))))).map((r) => !!r);
    await startWorker(build(2), first.caches).boot();
    expect(await kept()).toEqual([true, true, false]);
    await startWorker(build(3), first.caches).boot();
    expect(await kept()).toEqual([false, true, true]);
  });
});
