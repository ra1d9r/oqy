import { describe, expect, it } from 'vitest';
import { ClassAssignment, ClassCreated, ClassJoined, ClassOverview, ClassTasks, classOverview, correctAnswerOf, dayAtOffset, isClosedTask, resolveFixedPack, type AnswerLogEntry, type Task } from '@orleu/core';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { RateLimiter } from '../src/limit';
import { MemoryStorage } from '../src/storage';

const { tasks: pool, skills, fixedPacks } = loadContent();
const diagnostic = fixedPacks.find((d) => d.id === 'diagnostic-ru-v1')!;
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

/** Right answers to the first `n` closed tasks of the diagnostic, answered "now" (26 Nov 2026). */
function answers(studentId: string, n: number): AnswerLogEntry[] {
  return resolveFixedPack(diagnostic, pool, studentId)
    .tasks.filter(isClosedTask)
    .slice(0, n)
    .map((t: Task, i) => ({
      id: uuid(),
      taskId: t.id,
      packId: diagnostic.id,
      answer: correctAnswerOf(t as Parameters<typeof correctAnswerOf>[0]),
      answeredAt: new Date(Date.UTC(2026, 10, 26, 9, i)).toISOString(),
      mode: 'offline' as const,
      localScore: 1,
      status: 'checked' as const,
    }));
}

function setup(opts: { authLimiter?: RateLimiter } = {}) {
  const now = () => new Date('2026-11-26T10:00:00.000Z');
  const storage = new MemoryStorage();
  const app = createApp({ storage, pool, skills, fixedPacks, now }, opts);
  const call = async (path: string, body?: unknown, key?: string, ip = '10.0.0.1') => {
    const res = await app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, json: (await res.json()) as unknown, cache: res.headers.get('cache-control') };
  };
  const sync = (studentId: string, log: AnswerLogEntry[]) => call('/sync', { studentId, profileVersion: 0, log, lang: 'ru' });
  const create = async (name = '7 «А»') => ClassCreated.parse((await call('/class/create', { name })).json);
  return { storage, call, sync, create };
}

describe('class: create', () => {
  it('gives a code to type and a secret key, and stores only a hash of the key', async () => {
    const { storage, create } = setup();
    const made = await create('7 «А»');
    expect(made.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(made.teacherKey).toMatch(/^tk_[0-9a-f]{30}$/);
    const stored = (await storage.getClassByCode(made.code))!;
    expect(stored.keyHash).not.toContain(made.teacherKey);
    expect(JSON.stringify(stored)).not.toContain(made.teacherKey);
  });

  it('refuses an empty or too long name', async () => {
    const { call } = setup();
    expect((await call('/class/create', { name: '  ' })).status).toBe(400);
    expect((await call('/class/create', { name: 'x'.repeat(61) })).status).toBe(400);
    expect((await call('/class/create', { name: 'ok', extra: 1 })).status).toBe(400);
  });

  it('is paced per address', async () => {
    const { call } = setup({ authLimiter: new RateLimiter(2) });
    expect((await call('/class/create', { name: 'a' })).status).toBe(201);
    expect((await call('/class/create', { name: 'b' })).status).toBe(201);
    expect((await call('/class/create', { name: 'c' })).status).toBe(429);
    expect((await call('/class/create', { name: 'c' }, undefined, '10.0.0.2')).status).toBe(201);
  });
});

describe('class: join and overview', () => {
  it('shows a joined student with the name they gave, never an id or an answer', async () => {
    const { call, sync, create } = setup();
    const made = await create();
    await sync(A, answers(A, 4));
    const joined = await call('/class/join', { code: ` ${made.code.toLowerCase().slice(0, 3)}-${made.code.slice(3)} `, studentId: A, name: 'Айгерим' });
    expect(joined.status).toBe(200);
    expect(ClassJoined.parse(joined.json)).toEqual({ code: made.code, name: '7 «А»' });

    const res = await call('/class/overview', undefined, made.teacherKey);
    expect(res.status).toBe(200);
    expect(res.cache).toBe('no-store');
    const o = ClassOverview.parse(res.json);
    expect(o).toMatchObject({ name: '7 «А»', code: made.code });
    expect(o.students).toHaveLength(1);
    expect(o.students[0]).toMatchObject({ name: 'Айгерим', answers: 4, answers7: 4, activeDays7: 1, daysSince: 0 });
    expect(o.students[0]!.studentId).toBe('s1');
    expect(JSON.stringify(o)).not.toContain(A);
    expect(o.summary).toMatchObject({ students: 1, active7: 1 });
  });

  it('puts a student with no answers in the class as new', async () => {
    const { call, create } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: B, name: null });
    const o = ClassOverview.parse((await call('/class/overview', undefined, made.teacherKey)).json);
    expect(o.students[0]).toMatchObject({ name: null, answers: 0, attention: 'new' });
  });

  it('refuses a wrong or malformed code', async () => {
    const { call, create } = setup();
    await create();
    expect((await call('/class/join', { code: 'AAAAAA', studentId: A, name: null })).status).toBe(404);
    expect((await call('/class/join', { code: 'abc', studentId: A, name: null })).status).toBe(400);
    expect((await call('/class/join', { code: 'ABCDE0', studentId: A, name: null })).status).toBe(400);
  });

  it('keeps a student in one class at a time', async () => {
    const { call, create } = setup();
    const first = await create('first');
    const second = await create('second');
    await call('/class/join', { code: first.code, studentId: A, name: 'А' });
    await call('/class/join', { code: second.code, studentId: A, name: 'А' });
    expect(ClassOverview.parse((await call('/class/overview', undefined, first.teacherKey)).json).students).toHaveLength(0);
    expect(ClassOverview.parse((await call('/class/overview', undefined, second.teacherKey)).json).students).toHaveLength(1);
  });

  it('lets a student leave, and says if there was nothing to leave', async () => {
    const { call, create } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: A, name: 'А' });
    expect((await call('/class/leave', { studentId: A })).json).toEqual({ left: true });
    expect((await call('/class/leave', { studentId: A })).json).toEqual({ left: false });
    expect(ClassOverview.parse((await call('/class/overview', undefined, made.teacherKey)).json).students).toHaveLength(0);
  });

  it('does not let one student join or leave in the name of another student with an account', async () => {
    const { call, create, storage } = setup();
    const made = await create();
    // A student id that belongs to an account needs that account's token.
    await storage.createAccount({
      id: 'acc-1',
      email: 'a@b.kz',
      passwordHash: 'scrypt$x',
      studentId: A,
      settings: { name: 'А', grade: 8, lang: 'ru' },
      createdAt: new Date('2026-11-01T00:00:00Z').toISOString(),
    });
    expect((await call('/class/join', { code: made.code, studentId: A, name: 'А' })).status).toBe(401);
    expect((await call('/class/leave', { studentId: A })).status).toBe(401);
  });
});

describe('class: the teacher key', () => {
  it('is the only way in: no key, a wrong key, or a student id all get 401', async () => {
    const { call, create } = setup();
    const made = await create();
    expect((await call('/class/overview')).status).toBe(401);
    expect((await call('/class/overview', undefined, 'tk_' + '0'.repeat(30))).status).toBe(401);
    expect((await call('/class/overview', undefined, made.code.repeat(4))).status).toBe(401);
    expect((await call('/class/overview', undefined, A + A)).status).toBe(401);
  });

  it("shows one class only: another teacher's key does not open it", async () => {
    const { call, create } = setup();
    const one = await create('one');
    const two = await create('two');
    await call('/class/join', { code: one.code, studentId: A, name: 'А' });
    expect(ClassOverview.parse((await call('/class/overview', undefined, two.teacherKey)).json).students).toHaveLength(0);
  });

  it('follows a guest who becomes an account: the answers move and the place in class stays', async () => {
    const { call, create, storage } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: A, name: 'Аружан' });
    await storage.mergeStudent({ from: A, to: B, dropEntryIds: [], profile: { studentId: B, skills: [], version: 1, updatedAt: new Date('2026-11-26T10:00:00Z').toISOString() } });
    const o = ClassOverview.parse((await call('/class/overview', undefined, made.teacherKey)).json);
    expect(o.students.map((s) => s.name)).toEqual(['Аружан']);
  });

  it('keeps a merged student in one class: the latest join wins when the guest and the account were in different ones', async () => {
    const { create, storage } = setup();
    const x = await create('7 «А»');
    const y = await create('7 «Б»');
    const clsX = (await storage.getClassByCode(x.code))!;
    const clsY = (await storage.getClassByCode(y.code))!;
    await storage.joinClass(clsY.id, { studentId: B, name: 'Аккаунт', joinedAt: '2026-11-20T10:00:00.000Z' });
    await storage.joinClass(clsX.id, { studentId: A, name: 'Гость', joinedAt: '2026-11-25T10:00:00.000Z' });
    await storage.mergeStudent({ from: A, to: B, dropEntryIds: [], profile: { studentId: B, skills: [], version: 1, updatedAt: new Date('2026-11-26T10:00:00Z').toISOString() } });
    expect((await storage.getClassByCode(x.code))!.members.map((m) => m.studentId)).toEqual([B]);
    expect((await storage.getClassByCode(y.code))!.members).toEqual([]);
  });

  it('counts the level check as the student\'s own profile does: the teacher sees the same numbers', async () => {
    const { call, sync, create } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: A, name: 'А' });
    const log = answers(A, 8);
    await sync(A, log);
    const o = ClassOverview.parse((await call('/class/overview', undefined, made.teacherKey)).json);
    const byId = new Map(pool.map((t) => [t.id, t]));
    const dayOf = dayAtOffset(300);
    const own = classOverview({
      students: [{ studentId: A, name: 'А', log, reviews: [] }],
      skills,
      taskOf: (id) => byId.get(id),
      isDiagnostic: (id) => id === diagnostic.id,
      today: dayOf(new Date('2026-11-26T10:00:00.000Z')),
      dayOf,
    }).students[0]!;
    expect({ reading: o.students[0]!.reading, math: o.students[0]!.math }).toEqual({ reading: own.reading, math: own.math });
  });
});

describe('class: assignments', () => {
  /** The topic of the first closed task of the diagnostic: answering that task counts for it. */
  const firstTask = resolveFixedPack(diagnostic, pool, A).tasks.filter(isClosedTask)[0]!;
  const skillId = firstTask.skillIds[0]!;

  it('needs the teacher key, a real topic and a count the app offers', async () => {
    const { call, create } = setup();
    const made = await create();
    const ok = { skillId, count: 5, dueDays: null };
    expect((await call('/class/assign', ok)).status).toBe(401);
    expect((await call('/class/assign', ok, 'tk_' + '0'.repeat(30))).status).toBe(401);
    expect((await call('/class/assign', { ...ok, skillId: 'no.such.skill' }, made.teacherKey)).status).toBe(400);
    expect((await call('/class/assign', { ...ok, count: 7 }, made.teacherKey)).status).toBe(400);
    expect((await call('/class/assign', { ...ok, dueDays: 30 }, made.teacherKey)).status).toBe(400);
    const res = await call('/class/assign', ok, made.teacherKey);
    expect(res.status).toBe(201);
    expect(ClassAssignment.parse(res.json)).toMatchObject({ skillId, count: 5, dueAt: null });
  });

  it('sets a deadline in days from now', async () => {
    const { call, create } = setup();
    const made = await create();
    const a = ClassAssignment.parse((await call('/class/assign', { skillId, count: 10, dueDays: 3 }, made.teacherKey)).json);
    // Set on 26 Nov at 15:00 in Astana: due at the end of 29 Nov there (18:59:59.999 UTC).
    expect(a.dueAt).toBe('2026-11-29T18:59:59.999Z');
  });

  it('shows the teacher how many students did it, counting only answers after it was set', async () => {
    const { call, sync, create } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: A, name: 'А' });
    await call('/class/join', { code: made.code, studentId: B, name: 'Б' });
    // The answers are dated 9:00 on 26 Nov; the assignment is set at 10:00: nothing counts yet.
    await sync(A, answers(A, 6));
    await call('/class/assign', { skillId, count: 5, dueDays: null }, made.teacherKey);
    const o = ClassOverview.parse((await call('/class/overview', undefined, made.teacherKey)).json);
    expect(o.assignments).toHaveLength(1);
    expect(o.assignments[0]).toMatchObject({ skillId, count: 5, completed: 0, of: 2 });
  });

  it('lists the open ones for a student in the class, and drops those past their deadline', async () => {
    const { call, create, storage } = setup();
    const made = await create();
    await call('/class/join', { code: made.code, studentId: A, name: 'А' });
    await call('/class/assign', { skillId, count: 5, dueDays: 3 }, made.teacherKey);
    await call('/class/assign', { skillId, count: 10, dueDays: null }, made.teacherKey);
    const res = await call('/class/tasks', { studentId: A });
    expect(res.status).toBe(200);
    expect(ClassTasks.parse(res.json).assignments.map((x) => x.count)).toEqual([5, 10]);
    // The class comes with its code: a device that did not join it can still show it.
    expect(ClassTasks.parse(res.json).code).toBe(made.code);
    // Move the first deadline into the past: it is no longer shown.
    const cls = (await storage.getClassByCode(made.code))!;
    cls.assignments[0]!.dueAt = '2026-11-25T00:00:00.000Z';
    (storage as unknown as { data: { classes: Record<string, unknown> } }).data.classes[cls.id] = cls;
    expect(ClassTasks.parse((await call('/class/tasks', { studentId: A })).json).assignments.map((x) => x.count)).toEqual([10]);
  });

  it('says 404 to a student who is in no class', async () => {
    const { call } = setup();
    expect((await call('/class/tasks', { studentId: B })).status).toBe(404);
  });

  it('takes an assignment back; not another class\'s one', async () => {
    const { call, create } = setup();
    const one = await create('one');
    const two = await create('two');
    const a = ClassAssignment.parse((await call('/class/assign', { skillId, count: 5, dueDays: null }, one.teacherKey)).json);
    expect((await call('/class/unassign', { id: a.id }, two.teacherKey)).json).toEqual({ removed: false });
    expect((await call('/class/unassign', { id: a.id }, one.teacherKey)).json).toEqual({ removed: true });
    expect(ClassOverview.parse((await call('/class/overview', undefined, one.teacherKey)).json).assignments).toEqual([]);
    expect((await call('/class/unassign', { id: a.id })).status).toBe(401);
  });

  it('holds at most ten at once', async () => {
    const { call, create } = setup();
    const made = await create();
    for (let i = 0; i < 10; i++) expect((await call('/class/assign', { skillId, count: 5, dueDays: null }, made.teacherKey)).status).toBe(201);
    expect((await call('/class/assign', { skillId, count: 5, dueDays: null }, made.teacherKey)).status).toBe(400);
  });
});
