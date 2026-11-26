import { describe, expect, it } from 'vitest';
import { isClosedTask, type Answer, type Task } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { loadContent } from '../../../server/src/content';
import { MemoryStorage } from '../../../server/src/storage';
import { syncNow } from '../src/api/sync';
import { SKILLS } from '../src/content/bundled';
import { answerCourse, courseView, downloadCourse, handInCourse, sendCourse } from '../src/logic/course';
import { registerStudent, remainingTasks, submitAnswer } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { KvCourseFileStore } from '../src/storage/courseFile';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { anyAnswer } from './answers';

const content = loadContent();
const T0 = new Date('2026-11-25T06:00:00.000Z');

function server() {
  const storage = new MemoryStorage();
  const app = createApp({ storage, pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks, routes: content.routes, now: () => new Date('2026-11-25T08:00:00.000Z') });
  let online = true;
  const paths: string[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    if (!online) throw new TypeError('Network request failed');
    const path = String(url).replace('http://test', '');
    paths.push(path);
    return app.request(path, init);
  }) as typeof fetch;
  return { storage, opts: { baseUrl: 'http://test', fetch: fetchFn }, setOnline: (v: boolean) => (online = v), paths };
}

const answerOf = (t: Task): Answer => (isClosedTask(t) ? anyAnswer(t) : t.format === 'investigation' ? { type: 'verdict', suspectId: t.culprit, text: 'Он был там.' } : { type: 'free_text', text: 'Ответ.' });

describe('the offline course on the device', () => {
  it('downloads, is solved offline into its own file, handed in, and sent once when the network is back', async () => {
    const srv = server();
    const store = new AppStore(new MemoryKeyValueStore());
    const files = new KvCourseFileStore(new MemoryKeyValueStore());
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, T0);
    const diagnostic = (await store.loadPack())!;
    for (const task of remainingTasks(diagnostic, await store.readLog())) await submitAnswer(store, diagnostic, task, anyAnswer(task), T0);
    expect((await syncNow(store, srv.opts)).status).toBe('ok');

    expect(await downloadCourse(store, files, srv.opts)).toEqual({ status: 'ok' });
    const file = (await files.load())!;
    expect(file).toMatchObject({ status: 'open', entries: [] });
    expect(file.course.studentId).toBe(user.studentId);

    // No network from here: answer two blocks.
    srv.setOnline(false);
    for (const block of file.course.blocks.slice(0, 2)) {
      for (const task of block.tasks) await answerCourse(files, block, task, answerOf(task));
    }
    const answered = (await files.load())!.entries;
    expect(answered.length).toBeGreaterThan(1);
    // The course answers are not in the log yet: they leave as one file.
    const logBefore = (await store.readLog()).length;
    await expect(answerCourse(files, file.course.blocks[0]!, file.course.blocks[0]!.tasks[0]!, answerOf(file.course.blocks[0]!.tasks[0]!))).rejects.toThrow();

    await handInCourse(files);
    expect((await files.load())!.status).toBe('queued');
    expect(await sendCourse(store, files, srv.opts)).toEqual({ status: 'offline' });
    expect((await files.load())!.status).toBe('queued');

    srv.setOnline(true);
    expect(await sendCourse(store, files, srv.opts)).toEqual({ status: 'ok' });
    const sent = (await files.load())!;
    expect(sent).toMatchObject({ status: 'sent', rejected: 0 });
    const log = await store.readLog();
    expect(log.length).toBe(logBefore + answered.length);
    const synced = await store.loadSyncedIds();
    for (const e of answered) expect(synced.has(e.id)).toBe(true);
    expect(courseView(sent, await store.loadReviews())).toMatchObject({ answered: answered.length });
    // Nothing left to send; the normal sync does not resend the course answers.
    expect(await sendCourse(store, files, srv.opts)).toBeNull();
    expect(srv.paths.filter((p) => p === '/course/submit')).toHaveLength(2 - 1);
    // A new course can be downloaded after a sent one.
    expect(await downloadCourse(store, files, srv.opts)).toEqual({ status: 'ok' });
    expect((await files.load())!.course.id).not.toBe(file.course.id);
  });

  it('without network the download says so', async () => {
    const srv = server();
    srv.setOnline(false);
    const store = new AppStore(new MemoryKeyValueStore());
    await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, T0);
    expect(await downloadCourse(store, new KvCourseFileStore(new MemoryKeyValueStore()), srv.opts)).toEqual({ status: 'offline' });
  });
});
