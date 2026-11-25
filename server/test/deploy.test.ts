import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { MemoryLocalStore, SyncResponse, answerOffline, buildSyncRequest, createProfile, buildPack } from '@orleu/core';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { PgSnapshotStorage, pgSsl, type Query } from '../src/pg-storage';
import { serveWebExport } from '../src/static';

describe('serveWebExport: the web app on the same address as /sync', () => {
  const dist = mkdtempSync(join(tmpdir(), 'dist-'));
  writeFileSync(join(dist, 'index.html'), '<p>index</p>');
  writeFileSync(join(dist, 'today.html'), '<p>today</p>');
  writeFileSync(join(dist, '+not-found.html'), '<p>404</p>');
  mkdirSync(join(dist, '_expo', 'static', 'js'), { recursive: true });
  writeFileSync(join(dist, '_expo', 'static', 'js', 'app-abc.js'), 'console.log(1)');
  writeFileSync(join(tmpdir(), 'secret-outside.txt'), 'secret');

  const app = new Hono();
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/sync', (c) => c.json({ sync: true }));
  app.use('*', serveWebExport(dist));

  it('serves pages by expo-router name, with HTML not cached', async () => {
    const root = await app.request('/');
    expect(await root.text()).toBe('<p>index</p>');
    const today = await app.request('/today?mode=lesson');
    expect(today.status).toBe(200);
    expect(await today.text()).toBe('<p>today</p>');
    expect(today.headers.get('content-type')).toContain('text/html');
    expect(today.headers.get('cache-control')).toBe('no-cache');
  });

  it('caches hashed bundles for a long time', async () => {
    const js = await app.request('/_expo/static/js/app-abc.js');
    expect(js.headers.get('content-type')).toContain('javascript');
    expect(js.headers.get('cache-control')).toContain('immutable');
  });

  it('answers unknown paths with the not-found page and 404', async () => {
    const res = await app.request('/no/such/page');
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('<p>404</p>');
  });

  it('never leaves the dist folder', async () => {
    for (const path of ['/../secret-outside.txt', '/%2e%2e/secret-outside.txt', '/..%2Fsecret-outside.txt']) {
      const res = await app.request(path);
      expect(await res.text(), path).not.toContain('secret');
    }
  });

  it('leaves the API alone', async () => {
    expect(await (await app.request('/health')).json()).toEqual({ ok: true });
    expect(await (await app.request('/sync', { method: 'POST' })).json()).toEqual({ sync: true });
  });
});

/** A fake Postgres: one table, the two statements the adapter uses. */
function fakePg(opts: { failWrites?: boolean; slowFirstWrite?: boolean } = {}) {
  const rows = new Map<string, unknown>();
  const writes: string[] = [];
  let first = true;
  const query: Query = async (sql, params = []) => {
    if (sql.startsWith('CREATE TABLE')) return { rows: [] };
    if (sql.startsWith('SELECT')) {
      const data = rows.get(String(params[0]));
      return { rows: data === undefined ? [] : [{ data }] };
    }
    if (sql.startsWith('INSERT')) {
      if (opts.failWrites) throw new Error('db down');
      if (opts.slowFirstWrite && first) {
        first = false;
        await new Promise((r) => setTimeout(r, 30));
      }
      const json = String(params[1]);
      writes.push(json);
      rows.set(String(params[0]), JSON.parse(json));
      return { rows: [] };
    }
    throw new Error(`unexpected SQL: ${sql}`);
  };
  return { query, rows, writes };
}

describe('PgSnapshotStorage: state survives a restart of the server', () => {
  const { tasks, skills, fixedPacks } = loadContent();
  const T0 = new Date('2026-11-25T08:00:00.000Z');

  async function answerAndSync(storage: PgSnapshotStorage, device: MemoryLocalStore, student: string) {
    const app = createApp({ storage, pool: tasks, skills, fixedPacks, now: () => new Date('2026-11-25T12:00:00.000Z') });
    const res = await app.request('/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(await buildSyncRequest(device, student)),
    });
    return { status: res.status, body: res.status === 200 ? SyncResponse.parse(await res.json()) : null };
  }

  it('loads what was stored: issued packs and answers are still known after a restart', async () => {
    const db = fakePg();
    const student = 'stu-pg';
    const first = await PgSnapshotStorage.open(db.query);
    const profile = createProfile(student, skills.map((s) => s.id), T0);
    const pack = buildPack(profile, tasks, 5, { now: T0, id: 'pack-pg' });
    await first.commitSync({ profile, entries: [], pack });

    // "Restart": a new instance reads the same database.
    const second = await PgSnapshotStorage.open(db.query);
    expect(await second.getPack('pack-pg')).toEqual(pack);

    const device = new MemoryLocalStore();
    await device.savePack(pack);
    const task = pack.tasks.find((t) => t.format === 'mcq_text')!;
    await answerOffline(device, pack, task.id, { type: 'choice', optionId: task.format === 'mcq_text' ? task.answerKey : '' }, { now: T0 });
    const { status, body } = await answerAndSync(second, device, student);
    expect(status).toBe(200);
    expect(body!.profile.version).toBe(1); // accepted, not rejected as an unknown pack

    const third = await PgSnapshotStorage.open(db.query);
    expect((await third.getProfile(student))?.version).toBe(1);
  });

  it('writes in order, so a slow write never overwrites a newer state', async () => {
    const db = fakePg({ slowFirstWrite: true });
    const s = await PgSnapshotStorage.open(db.query);
    const p1 = createProfile('a', [], T0);
    const p2 = { ...createProfile('a', [], T0), version: 2 };
    await Promise.all([s.saveProfile(p1), s.saveProfile(p2)]);
    await s.flush();
    expect(db.writes).toHaveLength(2);
    const stored = db.rows.get('main') as { profiles: Record<string, { version: number }> };
    expect(stored.profiles.a!.version).toBe(2);
  });

  it('does not acknowledge a sync it could not store', async () => {
    const db = fakePg({ failWrites: true });
    const s = await PgSnapshotStorage.open(db.query);
    const device = new MemoryLocalStore();
    const { status } = await answerAndSync(s, device, 'stu-down');
    expect(status).toBe(500);
  });
});

describe('pgSsl', () => {
  it('uses TLS for external hosts only, and lets sslmode in the URL decide', () => {
    expect(pgSsl('postgres://u:p@dpg-abc123-a/db')).toBeUndefined(); // Render internal address
    expect(pgSsl('postgres://u:p@localhost:5432/db')).toBeUndefined();
    expect(pgSsl('postgres://u:p@127.0.0.1:5432/db')).toBeUndefined();
    expect(pgSsl('postgres://u:p@dpg-abc123-a.frankfurt-postgres.render.com/db')).toEqual({ rejectUnauthorized: false });
    expect(pgSsl('postgres://u:p@db.example.com/db?sslmode=require')).toBeUndefined();
  });
});
