import { describe, expect, it } from 'vitest';
import { assignTopic, createClass, joinClass, leaveClass, loadClassTasks, loadOverview, unassignTopic } from '../src/api/classroom';
import { SKILLS } from '../src/content/bundled';
import { registerStudent } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

/** A fake server: one answer per call, and a record of what it was asked. */
function fake(reply: { status: number; body?: unknown } | 'down') {
  const calls: { url: string; method: string; auth: string | null; body: unknown }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({ url, method: String(init.method), auth: headers.get('authorization'), body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (reply === 'down') throw new TypeError('network down');
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}
const opts = (f: typeof fetch) => ({ baseUrl: 'http://test', fetch: f });

async function student(name = 'Ерлан') {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name, grade: 7, lang: 'ru' }, SKILLS);
  return { store, user };
}

describe('student joins a class', () => {
  it('sends the code cleaned up, the student id and the name the student has', async () => {
    const { store, user } = await student();
    const s = fake({ status: 200, body: { code: 'ABC234', name: '7 «А»' } });
    const out = await joinClass(store, ' abc-234 ', opts(s.fetchFn));
    expect(out).toEqual({ status: 'ok', value: { code: 'ABC234', name: '7 «А»' } });
    expect(s.calls[0]).toMatchObject({ url: 'http://test/class/join', method: 'POST', body: { code: 'ABC234', studentId: user.studentId, name: 'Ерлан' } });
    expect(await store.loadClass()).toEqual({ code: 'ABC234', name: '7 «А»' });
  });

  it('does not go to the server with a code that cannot be one', async () => {
    const { store } = await student();
    const s = fake({ status: 200 });
    expect(await joinClass(store, 'ABC', opts(s.fetchFn))).toEqual({ status: 'invalid' });
    expect(await joinClass(store, 'ABCDE0', opts(s.fetchFn))).toEqual({ status: 'invalid' });
    expect(s.calls).toHaveLength(0);
  });

  it('tells apart: no such class, a busy server and no network; nothing is remembered', async () => {
    const { store } = await student();
    expect(await joinClass(store, 'ABC234', opts(fake({ status: 404 }).fetchFn))).toEqual({ status: 'not_found' });
    expect(await joinClass(store, 'ABC234', opts(fake({ status: 429 }).fetchFn))).toEqual({ status: 'busy' });
    expect(await joinClass(store, 'ABC234', opts(fake('down').fetchFn))).toEqual({ status: 'offline' });
    expect(await joinClass(store, 'ABC234', opts(fake({ status: 500 }).fetchFn))).toEqual({ status: 'error' });
    expect(await store.loadClass()).toBeNull();
  });

  it('a reply that is not a joined class is an error, not a membership', async () => {
    const { store } = await student();
    expect(await joinClass(store, 'ABC234', opts(fake({ status: 200, body: { nope: 1 } }).fetchFn))).toEqual({ status: 'error' });
    expect(await store.loadClass()).toBeNull();
  });

  it('leaving forgets the class only when the server agreed', async () => {
    const { store } = await student();
    await store.saveClass({ code: 'ABC234', name: '7 «А»' });
    expect(await leaveClass(store, opts(fake('down').fetchFn))).toEqual({ status: 'offline' });
    expect(await store.loadClass()).not.toBeNull();
    expect(await leaveClass(store, opts(fake({ status: 200, body: { left: true } }).fetchFn))).toEqual({ status: 'ok', value: null });
    expect(await store.loadClass()).toBeNull();
  });
});

describe('teacher', () => {
  it('creates a class and gets the code and the key', async () => {
    const s = fake({ status: 201, body: { code: 'ABC234', teacherKey: 'tk_' + 'a'.repeat(30), name: '7 «А»' } });
    const out = await createClass('  7 «А» ', opts(s.fetchFn));
    expect(out.status).toBe('ok');
    expect(s.calls[0]).toMatchObject({ url: 'http://test/class/create', body: { name: '7 «А»' } });
  });

  it('opens the class with the key in the Authorization header, never in the address', async () => {
    const overview = { name: '7 «А»', code: 'ABC234', assignments: [], students: [], summary: { students: 0, active7: 0, avgReading: null, avgMath: null, needAttention: 0, weakTopics: [] } };
    const s = fake({ status: 200, body: overview });
    const out = await loadOverview(' tk_' + 'b'.repeat(30) + ' ', opts(s.fetchFn));
    expect(out).toEqual({ status: 'ok', value: overview });
    expect(s.calls[0]!.url).toBe('http://test/class/overview');
    expect(s.calls[0]!.auth).toBe('Bearer tk_' + 'b'.repeat(30));
  });

  it('says the key does not fit on 401, and does not accept a reply of another shape', async () => {
    expect(await loadOverview('tk_' + 'c'.repeat(30), opts(fake({ status: 401 }).fetchFn))).toEqual({ status: 'denied' });
    expect(await loadOverview('tk_' + 'c'.repeat(30), opts(fake({ status: 200, body: { students: 'x' } }).fetchFn))).toEqual({ status: 'error' });
  });

  it('keeps the keys apart from the student: signing the student out does not lose them', async () => {
    const { store } = await student();
    await store.saveTeacherClass({ key: 'tk_' + 'd'.repeat(30), code: 'ABC234', name: '7 «А»' });
    await store.saveClass({ code: 'ABC234', name: '7 «А»' });
    await store.clearAll();
    expect(await store.loadClass()).toBeNull();
    expect(await store.loadTeacherClasses()).toEqual([{ key: 'tk_' + 'd'.repeat(30), code: 'ABC234', name: '7 «А»' }]);
  });

  it('holds several classes: a second one is added, the same key only updates its name, one can be taken off', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const a = { key: 'tk_' + 'a'.repeat(30), code: 'AAAAAA', name: '7 «А»' };
    const b = { key: 'tk_' + 'b'.repeat(30), code: 'BBBBBB', name: '7 «Б»' };
    expect(await store.loadTeacherClasses()).toEqual([]);
    await store.saveTeacherClass(a);
    await store.saveTeacherClass(b);
    await store.saveTeacherClass({ ...a, name: '7 «А» (рус.)' });
    expect((await store.loadTeacherClasses()).map((c) => c.name)).toEqual(['7 «А» (рус.)', '7 «Б»']);
    await store.removeTeacherClass(a.key);
    expect((await store.loadTeacherClasses()).map((c) => c.code)).toEqual(['BBBBBB']);
    await store.removeTeacherClass(b.key);
    expect(await store.loadTeacherClasses()).toEqual([]);
  });
});

describe('assignments', () => {
  it('the teacher sets a topic with the key in the header and gets it back', async () => {
    const reply = { id: 'a1', skillId: 'read.a', count: 10, createdAt: '2026-11-26T10:00:00.000Z', dueAt: null };
    const s = fake({ status: 201, body: reply });
    const out = await assignTopic('tk_' + 'e'.repeat(30), { skillId: 'read.a', count: 10, dueDays: null }, opts(s.fetchFn));
    expect(out).toEqual({ status: 'ok', value: reply });
    expect(s.calls[0]).toMatchObject({ url: 'http://test/class/assign', auth: 'Bearer tk_' + 'e'.repeat(30), body: { skillId: 'read.a', count: 10, dueDays: null } });
  });

  it('takes a topic back, and says so when the key does not fit', async () => {
    const s = fake({ status: 200, body: { removed: true } });
    expect(await unassignTopic('tk_' + 'e'.repeat(30), 'a1', opts(s.fetchFn))).toEqual({ status: 'ok', value: null });
    expect(await unassignTopic('tk_' + 'e'.repeat(30), 'a1', opts(fake({ status: 401 }).fetchFn))).toEqual({ status: 'denied' });
    expect(await unassignTopic('tk_' + 'e'.repeat(30), 'a1', opts(fake('down').fetchFn))).toEqual({ status: 'offline' });
  });

  it('a student asks what the class set, as themselves; not being in a class is its own answer', async () => {
    const { store, user } = await student();
    const reply = { name: '7 «А»', assignments: [{ id: 'a1', skillId: 'read.a', count: 5, createdAt: '2026-11-26T10:00:00.000Z', dueAt: null }] };
    const s = fake({ status: 200, body: reply });
    expect(await loadClassTasks(store, opts(s.fetchFn))).toEqual({ status: 'ok', value: reply });
    expect(s.calls[0]).toMatchObject({ url: 'http://test/class/tasks', body: { studentId: user.studentId } });
    expect(await loadClassTasks(store, opts(fake({ status: 404 }).fetchFn))).toEqual({ status: 'not_found' });
    expect(await loadClassTasks(store, opts(fake({ status: 200, body: { assignments: 'x' } }).fetchFn))).toEqual({ status: 'error' });
  });
});
