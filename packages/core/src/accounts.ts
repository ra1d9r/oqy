import { z } from 'zod';
import { answerMatchesTask, checkClosedAnswer } from './check';
import { AnswerLogEntry, Id, IsoDateTime, Lang, MAX_PLAN_SIZE, Review, isClosedTask, type Profile, type Task } from './contracts';
import { CLASS_CODE_ALPHABET } from './classroom';
import { AvatarStyle, Look } from './customize';
import { applyAnswerToProfile, createProfile } from './profile';

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

export const PASSWORD_MIN = 8;
/** scrypt of a very long password is slow: the cap keeps a login from being a cheap way to load the server. */
export const PASSWORD_MAX = 128;

/** Trimmed and lowercased first, so «Aru@Mail.kz » and «aru@mail.kz» are one account. */
export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const Password = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

/** What the account remembers about the student, so another device starts with the same name, grade and language. */
export const AccountSettings = z.strictObject({
  name: z.string().trim().min(1).max(60).nullable(),
  grade: z.union([z.literal(7), z.literal(8), z.literal(9)]),
  lang: Lang,
  /** Stage 8: the avatar and the flame, so they look the same on every device. */
  avatar: AvatarStyle.optional(),
  look: Look.optional(),
  /** The daily goal (items in the plan of the day), the same on every device. */
  dailyGoal: z.number().int().min(1).max(MAX_PLAN_SIZE).optional(),
  /** Minutes a day chosen by the student (12.10); the goal and the course follow from them. */
  dailyMinutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).optional(),
});
export type AccountSettings = z.infer<typeof AccountSettings>;

/** A guest becomes an account: the account takes the guest's student id, so nothing has to move. */
export const RegisterRequest = z.strictObject({
  email: Email,
  password: Password,
  studentId: Id,
  settings: AccountSettings,
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const LoginRequest = z.strictObject({
  email: Email,
  // Not the length rule of a new password: a wrong one is simply wrong.
  password: z.string().min(1).max(PASSWORD_MAX),
  /** The guest on this device, if it has answers: they join the account. */
  guestStudentId: Id.optional(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/**
 * No email is ever sent (there is no mail service), so a forgotten password is
 * reset with a recovery code the account was given when it was made: 16 letters
 * and digits without the look-alikes, shown once as «ABCD-EFGH-JKMN-PQRS».
 * Using it sets a new password and gives a new code; the old one is spent.
 */
export const RECOVERY_CODE_LENGTH = 16;
export const normalizeRecoveryCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isRecoveryCode = (raw: string) => {
  const code = normalizeRecoveryCode(raw);
  return code.length === RECOVERY_CODE_LENGTH && [...code].every((ch) => CLASS_CODE_ALPHABET.includes(ch));
};
/** «ABCDEFGHJKMNPQRS» → «ABCD-EFGH-JKMN-PQRS»: easier to write down and to read back. */
export const formatRecoveryCode = (raw: string) => (normalizeRecoveryCode(raw).match(/.{1,4}/g) ?? []).join('-');

export const ResetPasswordRequest = z.strictObject({
  email: Email,
  recoveryCode: z.string().min(1).max(40),
  newPassword: Password,
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequest>;

/**
 * A signed-in account asks for a new recovery code. The password is asked
 * again: a login token alone (a forgotten tab, a shared computer) must not be
 * enough to replace the code and then reset the password.
 */
export const NewRecoveryRequest = z.strictObject({ password: z.string().min(1).max(PASSWORD_MAX) });
export type NewRecoveryRequest = z.infer<typeof NewRecoveryRequest>;

/** What the server gives for a new or replaced recovery code. */
export const RecoveryResponse = z.strictObject({ recoveryCode: z.string() });
export type RecoveryResponse = z.infer<typeof RecoveryResponse>;

export const Token = z.string().min(20).max(200);
export const RefreshRequest = z.strictObject({ refreshToken: Token });
export type RefreshRequest = z.infer<typeof RefreshRequest>;

export const AuthTokens = z.strictObject({
  accessToken: Token,
  accessExpiresAt: IsoDateTime,
  refreshToken: Token,
  refreshExpiresAt: IsoDateTime,
});
export type AuthTokens = z.infer<typeof AuthTokens>;

export const AccountInfo = z.strictObject({
  email: z.string(),
  studentId: Id,
  settings: AccountSettings,
  createdAt: IsoDateTime,
});
export type AccountInfo = z.infer<typeof AccountInfo>;

export const AuthResponse = z.strictObject({
  account: AccountInfo,
  tokens: AuthTokens,
  /** Answers of this device's guest that joined the account at this login. */
  merged: z.number().int().nonnegative().optional(),
  /** A new account's recovery code: shown once, never stored in the clear. */
  recoveryCode: z.string().optional(),
});
export type AuthResponse = z.infer<typeof AuthResponse>;

/** Everything a new device needs to rebuild the student's log; profile, pack and plan come with the next sync. */
export const RestoreResponse = z.strictObject({
  log: z.array(AnswerLogEntry),
  reviews: z.array(Review),
});
export type RestoreResponse = z.infer<typeof RestoreResponse>;

export const AuthError = z.enum([
  'invalid_request',
  'email_taken',
  'student_taken',
  'wrong_credentials',
  'too_many_attempts',
  'auth_required',
  'token_expired',
  'token_invalid',
  'forbidden',
]);
export type AuthError = z.infer<typeof AuthError>;

// ---------------------------------------------------------------------------
// Pause after failed logins
// ---------------------------------------------------------------------------

export interface PausePolicy {
  /** Failures in a row that cost nothing: typos happen. */
  free: number;
  baseMs: number;
  maxMs: number;
}

/** Per email: three free tries, then 2 s, 4 s, 8 s… up to 15 minutes. */
export const EMAIL_PAUSE: PausePolicy = { free: 3, baseMs: 2_000, maxMs: 15 * 60_000 };
/** Per IP: a whole class can sit behind one school address, so the free part is large and the cap short. */
export const IP_PAUSE: PausePolicy = { free: 20, baseMs: 2_000, maxMs: 5 * 60_000 };

/** How long the next login must wait after `failures` failed ones in a row. */
export function loginPauseMs(failures: number, policy: PausePolicy): number {
  if (failures < policy.free) return 0;
  return Math.min(policy.maxMs, policy.baseMs * 2 ** Math.min(30, failures - policy.free));
}

// ---------------------------------------------------------------------------
// A guest joins an account
// ---------------------------------------------------------------------------

/** An answer as the server keeps it: its own score for closed tasks, the AI review for open ones. */
export interface StoredAnswer {
  entry: AnswerLogEntry;
  kind: 'closed' | 'open';
  score: number | null;
  review: Review | null;
  processedAt: string;
}

const byAnswerTime = <T extends StoredAnswer>(a: T, b: T) => Date.parse(a.entry.answeredAt) - Date.parse(b.entry.answeredAt);

/**
 * Joins a guest's answers into an account's by the rules of /sync: one
 * answer per task in a pack, one answer per open task. The account's answers
 * always stay; a guest answer that collides with one already kept is
 * dropped (the same diagnostic answered on two devices counts once).
 */
export function mergeAnswerLogs<T extends StoredAnswer>(account: readonly T[], guest: readonly T[]): { keep: T[]; drop: T[] } {
  const inPack = new Set<string>();
  const openTasks = new Set<string>();
  const take = (a: T) => {
    inPack.add(`${a.entry.packId}:${a.entry.taskId}`);
    if (a.kind === 'open') openTasks.add(a.entry.taskId);
  };
  account.forEach(take);
  const keep: T[] = [...account];
  const drop: T[] = [];
  for (const a of [...guest].sort(byAnswerTime)) {
    const clash = inPack.has(`${a.entry.packId}:${a.entry.taskId}`) || (a.kind === 'open' && openTasks.has(a.entry.taskId));
    if (clash) drop.push(a);
    else {
      take(a);
      keep.push(a);
    }
  }
  return { keep: keep.sort(byAnswerTime), drop };
}

/**
 * The profile rebuilt from stored answers in the order they were given:
 * closed ones checked again by code, open ones by their AI grade (pending
 * ones do not count yet). A future answer time is clamped to when the server
 * took the answer, as /sync does.
 */
export function replayProfile(
  studentId: string,
  skillIds: readonly string[],
  answers: readonly StoredAnswer[],
  taskById: (id: string) => Task | undefined,
  opts: { aiMaxScore: number; version: number; now: Date },
): Profile {
  const sorted = [...answers].sort(byAnswerTime);
  const at = (a: StoredAnswer) => new Date(Math.min(Date.parse(a.entry.answeredAt), Date.parse(a.processedAt)));
  let profile = createProfile(studentId, skillIds, sorted[0] ? at(sorted[0]) : opts.now);
  for (const a of sorted) {
    const task = taskById(a.entry.taskId);
    if (!task || !answerMatchesTask(task, a.entry.answer)) continue;
    if (isClosedTask(task)) profile = applyAnswerToProfile(profile, task, checkClosedAnswer(task, a.entry.answer), at(a), a.entry.answer);
    else if (a.review?.status === 'checked' && a.review.grade) {
      profile = applyAnswerToProfile(profile, task, { score: a.review.grade.score, maxScore: opts.aiMaxScore }, at(a));
    }
  }
  return { ...profile, version: opts.version, updatedAt: opts.now.toISOString() };
}
