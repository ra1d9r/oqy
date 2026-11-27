/**
 * Demo account for the presentation: a student with a long daily streak and
 * a proportional history — the level check, route steps done in order, and a
 * few spaced-review answers every day, better and better over time.
 *
 * It goes through the public API like a phone would (register, then /sync
 * with the whole log), so the server checks every answer itself.
 *
 *   DEMO_EMAIL=... DEMO_PASSWORD=... npm run demo:account -w @orleu/server -- --api https://orleu-literacy.onrender.com --days 60
 *
 * The password comes from the environment only; it is never printed or stored.
 */
import { randomUUID } from 'node:crypto';
import {
  AuthResponse,
  DEFAULT_TZ_OFFSET_MINUTES,
  SyncResponse,
  checkClosedAnswer,
  correctAnswerOf,
  isClosedTask,
  resolveFixedPack,
  resolveReviewPack,
  reviewPackId,
  stepPackId,
  type Answer,
  type AnswerLogEntry,
  type ClosedTask,
  type Task,
} from '@orleu/core';
import { loadContent } from '../src/content';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const API = arg('api', 'http://localhost:8787').replace(/\/+$/, '');
const DAYS = Math.max(2, Math.min(120, Number(arg('days', '60'))));
const NAME = arg('name', 'Демо');
const email = process.env.DEMO_EMAIL?.trim();
const password = process.env.DEMO_PASSWORD;
if (!email || !password) {
  console.error('Set DEMO_EMAIL and DEMO_PASSWORD in the environment.');
  process.exit(1);
}

const { tasks: pool, skills, fixedPacks, routes } = loadContent();
const LANG = 'ru' as const;
const TZ = DEFAULT_TZ_OFFSET_MINUTES;
const studentId = randomUUID();

/** A fixed pseudo-random stream, so one run is like another. */
let seed = 20261127;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

function wrongAnswer(task: ClosedTask): Answer {
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      return { type: 'choice', optionId: task.options.find((o) => o.id !== task.answerKey)!.id };
    case 'find_error':
    case 'math_find_error':
      return { type: 'error_ref', location: task.options.find((o) => o.id !== task.errorLocation)!.id };
    case 'numeric':
      return { type: 'number', value: task.answer + Math.max(1, Math.abs(task.answer) * 0.2) };
    case 'error_hunt':
      return { type: 'error_set', locations: [task.options.find((o) => !task.errors.some((e) => e.id === o.id))!.id] };
    case 'order':
      return { type: 'sequence', ids: [...task.answerOrder].reverse() };
    case 'match':
      return { type: 'pairs', pairs: task.left.map((l, i) => ({ left: l.id, right: task.pairs[(i + 1) % task.pairs.length]!.right })) };
    case 'cloze':
      return { type: 'fill', values: Object.fromEntries(task.blanks.map((b) => [b.id, b.options.find((o) => o !== b.answer)!])) };
  }
}

const todayLocal = Math.floor((Date.now() + TZ * 60_000) / 86_400_000);
/** A moment of a local day: from 16:00 on, a few minutes per answer. */
const at = (day: number, k: number) => new Date(day * 86_400_000 - TZ * 60_000 + (16 * 60 + k * 4) * 60_000).toISOString();

const log: AnswerLogEntry[] = [];
const add = (task: Task, packId: string, day: number, k: number, right: boolean) => {
  let answer: Answer;
  let localScore: number | null = null;
  if (isClosedTask(task)) {
    answer = right ? correctAnswerOf(task) : wrongAnswer(task);
    localScore = checkClosedAnswer(task, answer).score;
  } else if (task.format === 'investigation') {
    answer = { type: 'verdict', suspectId: task.culprit, text: 'Его слова расходятся с показаниями: в это время его видели в другом месте.' };
  } else {
    answer = { type: 'free_text', text: 'В тексте прямо сказано об этом, а из второго абзаца видно, почему так получилось.' };
  }
  log.push({ id: randomUUID(), taskId: task.id, packId, answer, answeredAt: at(day, k), mode: 'offline', localScore, status: localScore === null ? 'pending' : 'checked' });
};

const byId = new Map(pool.map((t) => [t.id, t]));
const firstDay = todayLocal - (DAYS - 1);

// Day 1: the level check, about two thirds right.
const diagnostic = resolveFixedPack(fixedPacks.find((d) => d.id === `diagnostic-${LANG}-v1`)!, pool, studentId);
diagnostic.tasks.forEach((t, i) => add(t, diagnostic.id, firstDay, i, rnd() < 0.65));

// Routes: one step of reading and of maths every other day, all right, in order, up to about 60 % of each.
const stepQueue = (['reading', 'math'] as const).map((m) => routes.find((r) => r.module === m && r.lang === LANG)!).map((r) => r.chapters.flatMap((c) => c.steps).map((s) => ({ route: r, step: s })));
let stepAt = [0, 0];

const closedSkills = skills.map((s) => s.id).filter((id) => pool.some((t) => t.lang === LANG && isClosedTask(t) && t.skillIds.includes(id)));
for (let d = 0; d < DAYS; d++) {
  const day = firstDay + d;
  const growth = d / Math.max(1, DAYS - 1);
  let k = d === 0 ? diagnostic.tasks.length : 0;
  if (d % 2 === 1) {
    for (const m of [0, 1]) {
      // About 60 % of each route: the demo still has steps to show.
      const next = stepAt[m]! < Math.round(stepQueue[m]!.length * 0.6) ? stepQueue[m]![stepAt[m]!] : undefined;
      if (!next) continue;
      stepAt[m]! += 1;
      for (const id of next.step.taskIds) add(byId.get(id)!, stepPackId(next.route, next.step), day, k++, true);
    }
  }
  // Spaced reviews: 2–3 topics, 2–3 tasks each; right more often as weeks go by.
  const topics = [...closedSkills].sort(() => rnd() - 0.5).slice(0, 2 + Math.floor(rnd() * 2));
  for (const skillId of topics) {
    const pack = resolveReviewPack(reviewPackId(LANG, skillId, day), pool, studentId)!;
    const picks = [...pack.tasks].sort(() => rnd() - 0.5).slice(0, 2 + Math.floor(rnd() * 2));
    for (const t of picks) add(t, pack.id, day, k++, rnd() < 0.55 + 0.35 * growth);
  }
}
log.sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt));

async function post(path: string, body: unknown, token?: string) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as unknown;
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(json)}`);
  return json;
}

const auth = AuthResponse.parse(await post('/auth/register', { email, password, studentId, settings: { name: NAME, grade: 8, lang: LANG } }));
if (auth.account.studentId !== studentId) throw new Error('This email already has an account with another student: use another email.');
let synced = 0;
let reply: SyncResponse | null = null;
for (let i = 0; i < log.length; i += 500) {
  const batch = log.slice(i, i + 500);
  reply = SyncResponse.parse(await post('/sync', { studentId, profileVersion: reply?.profile.version ?? 0, log: batch, lang: LANG, tzOffsetMinutes: TZ }, auth.tokens.accessToken));
  synced += batch.length;
}
const closed = log.filter((e) => e.localScore !== null);
console.log(`Demo account ready: ${DAYS}-day streak, ${log.length} answers (${closed.filter((e) => (e.localScore ?? 0) > 0).length} of ${closed.length} closed right), route steps ${stepAt[0]} reading / ${stepAt[1]} maths, ${synced} sent to ${API}.`);
