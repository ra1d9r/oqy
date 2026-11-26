import { describe, expect, it } from 'vitest';
import { EMAIL_PAUSE, Email, IP_PAUSE, LoginRequest, RegisterRequest, loginPauseMs, mergeAnswerLogs, replayProfile, type StoredAnswer } from '../src/accounts';
import type { Answer, Task } from '../src/contracts';
import { createProfile } from '../src/profile';
import { validTasks } from './fixtures';

let n = 0;
const answer = (taskId: string, packId: string, at: string, a: Answer, kind: 'closed' | 'open' = 'closed', grade: number | null = null): StoredAnswer => ({
  entry: {
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    taskId,
    packId,
    answer: a,
    answeredAt: at,
    mode: 'offline',
    localScore: null,
    status: kind === 'open' ? (grade === null ? 'pending' : 'checked') : 'checked',
  },
  kind,
  score: null,
  review: kind === 'open' ? { entryId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, taskId, status: grade === null ? 'pending' : 'checked', grade: grade === null ? null : { score: grade, errorType: 'none', feedback: 'Хорошо.' } } : null,
  processedAt: '2026-11-26T12:00:00.000Z',
});
const right: Answer = { type: 'choice', optionId: 'a' };
const wrong: Answer = { type: 'choice', optionId: 'b' };
const text: Answer = { type: 'free_text', text: 'Ответ ученика.' };

describe('account contracts', () => {
  it('treats an email in another case and with spaces as the same one', () => {
    expect(Email.parse('  Aru@Mail.KZ ')).toBe('aru@mail.kz');
    expect(Email.safeParse('not-an-email').success).toBe(false);
  });

  it('asks a new password for at least 8 characters, but any non-empty one at login', () => {
    const reg = { email: 'a@b.kz', studentId: 's1', settings: { name: null, grade: 8, lang: 'ru' } };
    expect(RegisterRequest.safeParse({ ...reg, password: '1234567' }).success).toBe(false);
    expect(RegisterRequest.safeParse({ ...reg, password: '12345678' }).success).toBe(true);
    expect(RegisterRequest.safeParse({ ...reg, password: 'x'.repeat(129) }).success).toBe(false);
    expect(LoginRequest.safeParse({ email: 'a@b.kz', password: '1' }).success).toBe(true);
  });
});

describe('loginPauseMs', () => {
  it('lets a few typos pass, then doubles the pause up to the cap', () => {
    expect([0, 1, 2].map((f) => loginPauseMs(f, EMAIL_PAUSE))).toEqual([0, 0, 0]);
    expect([3, 4, 5].map((f) => loginPauseMs(f, EMAIL_PAUSE))).toEqual([2_000, 4_000, 8_000]);
    expect(loginPauseMs(40, EMAIL_PAUSE)).toBe(15 * 60_000);
  });

  it('is lenient per IP: a class logs in from one school address', () => {
    expect(loginPauseMs(19, IP_PAUSE)).toBe(0);
    expect(loginPauseMs(1000, IP_PAUSE)).toBe(5 * 60_000);
  });
});

describe('mergeAnswerLogs', () => {
  it('keeps every account answer and adds the guest ones, in answer order', () => {
    const acc = [answer('t-mcq', 'pack-a', '2026-11-20T10:00:00.000Z', right)];
    const guest = [answer('t-who', 'pack-g', '2026-11-19T10:00:00.000Z', right)];
    const { keep, drop } = mergeAnswerLogs(acc, guest);
    expect(keep.map((a) => a.entry.taskId)).toEqual(['t-who', 't-mcq']);
    expect(drop).toEqual([]);
  });

  it('drops a guest answer to a task the account already answered in the same pack', () => {
    const acc = [answer('t-mcq', 'diagnostic-ru-v1', '2026-11-20T10:00:00.000Z', right)];
    const guest = [answer('t-mcq', 'diagnostic-ru-v1', '2026-11-19T10:00:00.000Z', wrong), answer('t-mcq', 'other-pack', '2026-11-19T11:00:00.000Z', wrong)];
    const { keep, drop } = mergeAnswerLogs(acc, guest);
    expect(drop.map((a) => a.entry.packId)).toEqual(['diagnostic-ru-v1']);
    expect(keep.map((a) => a.entry.packId)).toEqual(['other-pack', 'diagnostic-ru-v1']);
  });

  it('keeps one answer per open task in any pack', () => {
    const acc = [answer('t-zh', 'library', '2026-11-20T10:00:00.000Z', text, 'open', 8)];
    const guest = [answer('t-zh', 'lesson', '2026-11-21T10:00:00.000Z', text, 'open')];
    expect(mergeAnswerLogs(acc, guest).drop).toHaveLength(1);
  });
});

describe('replayProfile', () => {
  const tasks = new Map<string, Task>(Object.values(validTasks).map((t) => [t.id, t]));
  const opts = { aiMaxScore: 10, version: 7, now: new Date('2026-11-26T12:00:00.000Z') };

  it('rebuilds the profile from closed answers and graded open ones, pending ones wait', () => {
    const log = [
      answer('t-mcq', 'p', '2026-11-20T10:00:00.000Z', right),
      answer('t-zh', 'p', '2026-11-20T11:00:00.000Z', text, 'open', 9),
      answer('t-zh', 'q', '2026-11-20T12:00:00.000Z', text, 'open'),
    ];
    const profile = replayProfile('s1', ['read.comprehension', 'math.reasoning'], log, (id) => tasks.get(id), opts);
    const fresh = createProfile('s1', ['read.comprehension', 'math.reasoning'], new Date('2026-11-20T10:00:00.000Z'));
    const onlyClosed = replayProfile('s1', ['read.comprehension', 'math.reasoning'], log.slice(0, 1), (id) => tasks.get(id), opts);
    expect(profile.skills[0]).not.toEqual(onlyClosed.skills[0]);
    expect(profile.skills[1]).toEqual(fresh.skills[1]);
    expect(profile.version).toBe(7);
    expect(profile.studentId).toBe('s1');
  });

  it('gives the same profile whatever order the answers come in', () => {
    const a = answer('t-mcq', 'p', '2026-11-20T10:00:00.000Z', right);
    const b = answer('t-who', 'p', '2026-11-21T10:00:00.000Z', wrong);
    const one = replayProfile('s1', ['read.comprehension'], [a, b], (id) => tasks.get(id), opts);
    const two = replayProfile('s1', ['read.comprehension'], [b, a], (id) => tasks.get(id), opts);
    expect(one).toEqual(two);
  });

  it('skips answers to unknown tasks and answers that do not fit the task', () => {
    const log = [answer('gone', 'p', '2026-11-20T10:00:00.000Z', right), answer('t-mcq', 'p', '2026-11-20T10:00:00.000Z', text)];
    const profile = replayProfile('s1', ['read.comprehension'], log, (id) => tasks.get(id), opts);
    expect(profile.skills).toEqual(createProfile('s1', ['read.comprehension'], new Date('2026-11-20T10:00:00.000Z')).skills);
  });
});
