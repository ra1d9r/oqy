/**
 * Console demo of the vertical slice:
 * pack -> offline answers -> local log -> POST /sync -> profile -> new pack,
 * then the same log again to show idempotency. In-process, no network, no AI.
 */
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildPack,
  buildSyncRequest,
  correctAnswerOf,
  createProfile,
  isClosedTask,
  type Answer,
  type Profile,
  type Task,
} from '@orleu/core';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';

const STUDENT = 'demo-student';
const { tasks, skills } = loadContent();
const titles = new Map(skills.map((s) => [s.id, s.title]));
const storage = new MemoryStorage();
const app = createApp({ storage, pool: tasks, skills, onRejected: (_e, r) => console.log(`  отклонено: ${r}`) });

const line = (s = '') => console.log(s);
const fmt = (x: number) => x.toFixed(2);

function printProfile(p: Profile, before?: Profile) {
  for (const s of p.skills) {
    const prev = before?.skills.find((b) => b.skillId === s.skillId);
    const delta = prev ? s.mastery - prev.mastery : 0;
    const arrow = !prev || Math.abs(delta) < 1e-9 ? '' : delta > 0 ? `  (+${fmt(delta)})` : `  (${fmt(delta)})`;
    line(
      `  ${(titles.get(s.skillId) ?? s.skillId).padEnd(20)} mastery ${fmt(s.mastery)}${arrow.padEnd(10)}` +
        ` uncertainty ${fmt(s.uncertainty)}  next review ${s.nextReviewAt.slice(0, 10)}`,
    );
  }
}

function printPack(tasksInPack: readonly Task[]) {
  for (const t of tasksInPack) {
    line(`  • ${t.id.padEnd(22)} ${t.format.padEnd(9)} difficulty ${fmt(t.difficulty)}  [${t.skillIds.map((id) => titles.get(id)).join(', ')}]`);
  }
}

/** A right or a wrong answer for any format; open answers wait for the AI. */
function demoAnswer(task: Task, correct: boolean): Answer {
  if (isClosedTask(task)) {
    if (correct) return correctAnswerOf(task);
    switch (task.format) {
      case 'mcq_text':
      case 'who_said_what':
      case 'riddle':
        return { type: 'choice', optionId: task.options.find((o) => o.id !== task.answerKey)!.id };
      case 'find_error':
      case 'math_find_error':
        return { type: 'error_ref', location: task.options.find((o) => o.id !== task.errorLocation)!.id };
      case 'numeric':
        return { type: 'number', value: task.answer + 1 };
      case 'error_hunt': {
        const errors = new Set(task.errors.map((e) => e.id));
        return { type: 'error_set', locations: [task.options.find((o) => !errors.has(o.id))?.id ?? task.options[0]!.id] };
      }
    }
  }
  if (task.format === 'investigation') {
    const suspect = correct ? task.culprit : task.suspects.find((s) => s.id !== task.culprit)!.id;
    return { type: 'verdict', suspectId: suspect, text: 'Его показание расходится со временем, указанным в других показаниях.' };
  }
  return { type: 'free_text', text: 'Сомнение вызывают слова Армана: в среду физкультуры не было.' };
}

async function postSync(body: unknown) {
  const res = await app.request('/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return SyncResponse.parse(await res.json());
}

async function main() {
  const now = new Date();
  const profile = createProfile(
    STUDENT,
    skills.map((s) => s.id),
    now,
  );
  const pack = buildPack(profile, tasks.filter((t) => t.lang === 'ru'), 5, { now });
  await storage.saveProfile(profile);
  await storage.savePack(pack);

  const device = new MemoryLocalStore();
  await device.saveProfile(profile);
  await device.savePack(pack);

  line('1) Стартовый профиль (сервер)');
  printProfile(profile);
  line();
  line(`2) Пакет ${pack.id.slice(0, 8)}… скачан на устройство (${pack.tasks.length} заданий; сложность ученику не видна)`);
  printPack(pack.tasks);
  line();

  line('3) Офлайн: отвечаем, проверка на устройстве');
  const plan = [true, true, false, true, false];
  for (const [i, task] of pack.tasks.entries()) {
    const r = await answerOffline(device, pack, task.id, demoAnswer(task, plan[i] ?? true));
    const verdict = r.result ? (r.result.correct ? 'верно  ' : 'неверно') : 'ждёт ИИ';
    line(`  ${task.id.padEnd(22)} ${verdict}   баллы ${r.packScore.score} из ${r.packScore.maxScore}`);
  }
  line();

  const request = await buildSyncRequest(device, STUDENT);
  line(`4) Синхронизация: POST /sync, в логе ${request.log.length} записей`);
  const res = await postSync(request);
  line(`  профиль: версия ${profile.version} -> ${res.profile.version}`);
  printProfile(res.profile, profile);
  if (res.reviews.length) line(`  разборы открытых: ${res.reviews.map((r) => r.status).join(', ')}`);
  line();
  line(`5) Новый пакет ${res.pack.id.slice(0, 8)}… (задания из первого пакета не повторяются)`);
  printPack(res.pack.tasks);
  line();

  line('6) Повторная отправка того же лога');
  const again = await postSync(request);
  const same = JSON.stringify(again.profile) === JSON.stringify(res.profile) && again.pack.id === res.pack.id;
  line(`  профиль версия ${again.profile.version}, пакет ${again.pack.id.slice(0, 8)}… -> ${same ? 'ничего не изменилось (идемпотентно)' : 'ОШИБКА: профиль изменился'}`);
  if (!same) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
