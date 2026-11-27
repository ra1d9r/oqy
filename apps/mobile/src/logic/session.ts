import {
  ANSWER_TYPE_BY_FORMAT,
  AnswerLogEntry,
  MAX_FREE_TEXT,
  answerOffline,
  applyAnswerToProfile,
  checkClosedAnswer,
  createProfile,
  isClosedTask,
  remainingInPack,
  type Answer,
  type CheckResult,
  type Confidence,
  type Lang,
  type ModuleName,
  type CriterionResult,
  type OfflineAnswerResult,
  type Pack,
  type Profile,
  type Review,
  type Skill,
  type SkillState,
  type Task,
} from '@orleu/core';
import type { AppStore, StudentUser } from '../storage/appStore';
import { DIAGNOSTICS, diagnosticPack, taskById } from '../content/bundled';
import { uuidv4 } from '../ids';

/**
 * Screen-independent logic of solving tasks. The screens only collect a
 * Selection and render what these functions return.
 */

/**
 * What the student did on screen: tapped an option or a fragment, typed text
 * or digits on the keypad, marked several sentences, named a suspect.
 */
export type Selection =
  | { kind: 'option'; id: string; hints?: number }
  | { kind: 'text'; text: string }
  | { kind: 'number'; raw: string; hints?: number }
  | { kind: 'set'; ids: readonly string[] }
  | { kind: 'verdict'; suspectId: string | null; text: string }
  | { kind: 'sequence'; ids: readonly string[] }
  | { kind: 'pairs'; pairs: Readonly<Record<string, string>> }
  | { kind: 'fill'; values: Readonly<Record<string, string>> };

/** «-12,5» typed on the keypad → -12.5; anything else (empty, «,», «-») → null. */
export function parseTyped(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : null;
}

/** Turns a selection into the Answer the task format expects, or null if it does not fit / is empty. */
/** Said or written around the answer: own words before the options, and how sure the student was. */
export interface AnswerExtras {
  recall?: string;
  confidence?: Confidence;
}

export function answerFor(task: Task, selection: Selection, extras: AnswerExtras = {}): Answer | null {
  const base = answerOf(task, selection);
  if (!base) return null;
  const recall = extras.recall !== undefined && (base.type === 'choice' || base.type === 'error_ref') ? { recall: extras.recall.slice(0, 500) } : {};
  const confidence = extras.confidence && ['choice', 'error_ref', 'number', 'error_set', 'sequence', 'pairs', 'fill'].includes(base.type) ? { confidence: extras.confidence } : {};
  return { ...base, ...recall, ...confidence } as Answer;
}

function answerOf(task: Task, selection: Selection): Answer | null {
  const type = ANSWER_TYPE_BY_FORMAT[task.format];
  const optionIds = 'options' in task ? new Set(task.options.map((o) => o.id)) : new Set<string>();
  switch (type) {
    case 'free_text': {
      if (selection.kind !== 'text') return null;
      const text = selection.text.trim().slice(0, MAX_FREE_TEXT);
      return text ? { type, text } : null;
    }
    case 'choice':
      if (selection.kind !== 'option' || !optionIds.has(selection.id)) return null;
      return selection.hints ? { type, optionId: selection.id, hintsUsed: Math.min(3, selection.hints) } : { type, optionId: selection.id };
    case 'error_ref':
      if (selection.kind !== 'option' || !optionIds.has(selection.id)) return null;
      return selection.hints ? { type, location: selection.id, hintsUsed: Math.min(3, selection.hints) } : { type, location: selection.id };
    case 'number': {
      const value = selection.kind === 'number' ? parseTyped(selection.raw) : null;
      if (value === null || selection.kind !== 'number') return null;
      return selection.hints ? { type, value, hintsUsed: Math.min(3, selection.hints) } : { type, value };
    }
    case 'error_set': {
      if (selection.kind !== 'set' || selection.ids.length === 0 || !selection.ids.every((id) => optionIds.has(id))) return null;
      return { type, locations: [...new Set(selection.ids)] };
    }
    case 'verdict': {
      if (selection.kind !== 'verdict' || task.format !== 'investigation') return null;
      const text = selection.text.trim().slice(0, MAX_FREE_TEXT);
      const suspect = task.suspects.some((s) => s.id === selection.suspectId);
      return suspect && text && selection.suspectId ? { type, suspectId: selection.suspectId, text } : null;
    }
    case 'sequence':
      return selection.kind === 'sequence' && task.format === 'order' && selection.ids.length === task.items.length ? { type, ids: [...selection.ids] } : null;
    case 'pairs': {
      // Every left card needs a partner before the answer can be sent.
      if (selection.kind !== 'pairs' || task.format !== 'match' || !task.left.every((l) => selection.pairs[l.id])) return null;
      return { type, pairs: task.left.map((l) => ({ left: l.id, right: selection.pairs[l.id]! })) };
    }
    case 'fill': {
      if (selection.kind !== 'fill' || task.format !== 'cloze' || !task.blanks.every((b) => selection.values[b.id])) return null;
      return { type, values: Object.fromEntries(task.blanks.map((b) => [b.id, selection.values[b.id]!])) };
    }
    default:
      return null;
  }
}

/** The text of an open answer, whatever its type. */
export function openAnswerText(answer: Answer): string | null {
  return answer.type === 'free_text' || answer.type === 'verdict' ? answer.text : null;
}

export function answeredTaskIds(pack: Pack, log: readonly AnswerLogEntry[]): Set<string> {
  return new Set(log.filter((e) => e.packId === pack.id).map((e) => e.taskId));
}

/** Tasks of the pack not answered yet, in pack order (see remainingInPack in core). */
export function remainingTasks(pack: Pack, log: readonly AnswerLogEntry[], synced?: ReadonlySet<string>): Task[] {
  return remainingInPack(pack, log, synced);
}

export function packProgress(pack: Pack, log: readonly AnswerLogEntry[], synced?: ReadonlySet<string>) {
  const total = pack.tasks.length;
  return { answered: total - remainingInPack(pack, log, synced).length, total };
}

/**
 * Lesson / diagnostic answer: checked on the device, appended to the log,
 * and (for closed tasks) applied to the provisional local profile with the
 * same core function the server uses. The server's profile replaces it at
 * the next sync.
 */
/**
 * Self-explanation («почему?») of a right answer: its own log entry that
 * points at the answer. It is sent with the next sync and graded by the AI;
 * it never counts as a second answer to the task.
 */
export async function explainAnswer(store: AppStore, original: AnswerLogEntry, text: string, now: Date = new Date()): Promise<AnswerLogEntry> {
  const entry = AnswerLogEntry.parse({
    id: uuidv4(),
    taskId: original.taskId,
    packId: original.packId,
    answer: { type: 'explanation', entryId: original.id, text: text.trim().slice(0, MAX_FREE_TEXT) },
    answeredAt: now.toISOString(),
    mode: 'offline',
    localScore: null,
    status: 'pending',
  });
  await store.appendLog(entry);
  return entry;
}

export async function submitAnswer(
  store: AppStore,
  pack: Pack,
  task: Task,
  answer: Answer,
  now: Date = new Date(),
  mode: AnswerLogEntry['mode'] = 'offline',
): Promise<{ outcome: OfflineAnswerResult; profile: Profile | null }> {
  const outcome = await answerOffline(store, pack, task.id, answer, { now, mode, newId: uuidv4 });
  let profile = await store.loadProfile();
  if (outcome.result && profile) {
    profile = applyAnswerToProfile(profile, task, outcome.result, now, answer);
    await store.saveProfile(profile);
  }
  return { outcome, profile };
}

/**
 * Second pass over a finished pack ("practice"): checked locally for
 * feedback only. Nothing is logged and the profile is not touched, so it
 * cannot inflate mastery.
 */
export function checkPractice(task: Task, answer: Answer): CheckResult | null {
  return isClosedTask(task) ? checkClosedAnswer(task, answer) : null;
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const masteryPercent = (mastery: number) => Math.round(Math.max(0, Math.min(1, mastery)) * 100);

/** Nothing answered for this skill yet: its mastery is only the starting guess. */
export const isMeasured = (state: SkillState) => state.uncertainty < 1;

/** Fewer than about four answers: the percentage can still move a lot. */
export const LITTLE_DATA_UNCERTAINTY = 0.6;
export const hasLittleData = (state: SkillState) => state.uncertainty > LITTLE_DATA_UNCERTAINTY;

/** Weakest skills first (ties by catalog order). */
export function weakestSkills(profile: Profile, skills: readonly Skill[], n = 3): { skill: Skill; state: SkillState }[] {
  return skills
    .flatMap((skill) => {
      const state = profile.skills.find((s) => s.skillId === skill.id);
      return state ? [{ skill, state }] : [];
    })
    .sort((a, b) => a.state.mastery - b.state.mastery)
    .slice(0, n);
}

export function unsyncedCount(log: readonly AnswerLogEntry[], synced: ReadonlySet<string>): number {
  return log.filter((e) => !synced.has(e.id)).length;
}

/** Open answers that have no AI grade yet. */
export function awaitingAiCount(log: readonly AnswerLogEntry[], reviews: readonly Review[]): number {
  const checked = new Set(reviews.filter((r) => r.status === 'checked').map((r) => r.entryId));
  return log.filter((e) => e.status === 'pending' && !checked.has(e.id)).length;
}

export const TITLE_CHARS = 70;

/** First sentence of the text, shortened to one or two lines. */
export function taskTitle(task: Pick<Task, 'body'>): string {
  const text = task.body.replace(/\s+/g, ' ').trim();
  const first = /^.+?[.!?…](?=[»"]?(\s|$))[»"]?/.exec(text)?.[0] ?? text;
  if (first.length <= TITLE_CHARS) return first;
  const cut = first.slice(0, TITLE_CHARS - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), TITLE_CHARS / 2)).trimEnd()}…`;
}

/** Tasks the student has answered in any pack, latest first, as far as their texts are on the device. */
export function readingTasks(log: readonly AnswerLogEntry[], known: readonly Task[]): Task[] {
  const byId = new Map(known.map((t) => [t.id, t]));
  const latestFirst = [...log].sort((a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt));
  return [...new Set(latestFirst.map((e) => e.taskId))].flatMap((id) => byId.get(id) ?? []);
}

/**
 * Is there anything to sync? `now`: answers to send or no pack at all;
 * `later`: only grades to ask for again; `none`: nothing, or the diagnostic
 * has not been started (a sync would swap its pack for an issued copy).
 */
export async function pendingWork(store: AppStore): Promise<'now' | 'later' | 'none'> {
  const user = await store.loadUser();
  const log = await store.readLog();
  if (!user || (user.diagnostic === 'pending' && log.length === 0)) return 'none';
  if (unsyncedCount(log, await store.loadSyncedIds()) > 0 || !(await store.loadPack())) return 'now';
  return awaitingAiCount(log, await store.loadReviews()) > 0 ? 'later' : 'none';
}

export interface AiReviewView {
  /** An open answer, or a «почему?» to a right closed answer (methods). */
  kind: 'open' | 'explanation';
  entryId: string;
  taskId: string;
  /** For an explanation: the answer it explains. */
  forEntryId: string | null;
  answeredAt: string;
  /** Start of the student's own answer, so they recognise it (the task may be gone from the phone). */
  answerPreview: string;
  score: number;
  feedback: string;
  /** Empty for grades given before the per-criterion grading. */
  criteria: readonly CriterionResult[];
  nextStep: string | null;
}

export const ANSWER_PREVIEW_CHARS = 80;

/** AI-graded open answers and explanations, newest first. Reviews without a log entry or a grade are skipped. */
export function aiReviews(log: readonly AnswerLogEntry[], reviews: readonly Review[], limit = 3, kinds: readonly AiReviewView['kind'][] = ['open', 'explanation']): AiReviewView[] {
  const byId = new Map(log.map((e) => [e.id, e]));
  return reviews
    .flatMap((r) => {
      const entry = byId.get(r.entryId);
      const explanation = entry?.answer.type === 'explanation' ? entry.answer : null;
      const kind = explanation ? ('explanation' as const) : ('open' as const);
      const raw = explanation ? explanation.text : entry ? openAnswerText(entry.answer) : null;
      if (r.status !== 'checked' || !r.grade || raw === null || !kinds.includes(kind)) return [];
      const text = raw.replace(/\s+/g, ' ').trim();
      const answerPreview = text.length > ANSWER_PREVIEW_CHARS ? `${text.slice(0, ANSWER_PREVIEW_CHARS - 1)}…` : text;
      const { score, feedback, criteria = [], nextStep = null } = r.grade;
      return [{ kind, entryId: r.entryId, taskId: entry!.taskId, forEntryId: explanation?.entryId ?? null, answeredAt: entry!.answeredAt, answerPreview, score, feedback, criteria, nextStep }];
    })
    .sort((a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt))
    .slice(0, limit);
}

/**
 * Switches the language of the interface and of the tasks. New tasks come
 * with the next sync; a diagnostic without answers is swapped right away,
 * because it needs no network.
 */
export async function switchLanguage(store: AppStore, lang: Lang): Promise<void> {
  const user = await store.loadUser();
  if (!user || user.lang === lang) return;
  await store.saveUser({ ...user, lang });
  const pack = await store.loadPack();
  const untouched = (await store.readLog()).length === 0;
  if (untouched && pack && Object.values(DIAGNOSTICS).some((d) => d.id === pack.id)) await store.savePack(diagnosticPack(user.studentId, lang));
}

/**
 * Registration: a new immutable studentId, a provisional profile and the
 * bundled diagnostic as the first pack. Works fully offline.
 */
export async function registerStudent(
  store: AppStore,
  input: Pick<StudentUser, 'name' | 'grade' | 'lang' | 'dailyMinutes' | 'dailyGoal'>,
  skills: readonly Skill[],
  now: Date = new Date(),
): Promise<StudentUser> {
  const existing = await store.loadUser();
  if (existing) return existing;
  const user: StudentUser = {
    studentId: uuidv4(),
    name: input.name?.trim() || null,
    grade: input.grade,
    lang: input.lang,
    createdAt: now.toISOString(),
    diagnostic: 'pending',
    ...(input.dailyMinutes ? { dailyMinutes: input.dailyMinutes } : {}),
    ...(input.dailyGoal ? { dailyGoal: input.dailyGoal } : {}),
  };
  await store.saveUser(user);
  await store.saveProfile(
    createProfile(
      user.studentId,
      skills.map((s) => s.id),
      now,
    ),
  );
  await store.savePack(diagnosticPack(user.studentId, user.lang));
  return user;
}

const DIAGNOSTIC_PACK_IDS = new Set(Object.values(DIAGNOSTICS).map((d) => d.id));

/**
 * Score of the level check in one subject: closed answers given in a
 * diagnostic pack (either language). Counted by the pack id of the answer,
 * not by the current pack, because a sync right after the check already
 * replaces the pack on the phone.
 */
export function diagnosticScore(log: readonly AnswerLogEntry[], module: ModuleName): { score: number; max: number } {
  const entries = log.filter((e) => DIAGNOSTIC_PACK_IDS.has(e.packId) && e.localScore !== null && taskById(e.taskId)?.module === module);
  return { score: entries.reduce((s, e) => s + (e.localScore ?? 0), 0), max: entries.length };
}
