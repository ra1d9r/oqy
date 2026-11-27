/**
 * Data contracts shared by the client, the server and the AI proxy.
 *
 * These zod schemas are the single source of truth: every TypeScript type
 * is derived with `z.infer`, and the same schemas validate content files,
 * sync payloads and AI responses. All objects are strict (unknown keys are
 * rejected) so that malformed data fails loudly instead of leaking through.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const Id = z.string().min(1).max(128);
export const IsoDateTime = z.iso.datetime({ offset: true });

export const Lang = z.enum(['ru', 'kk']);
export type Lang = z.infer<typeof Lang>;

export const ModuleName = z.enum(['reading', 'math']);
export type ModuleName = z.infer<typeof ModuleName>;

export const TaskFormat = z.enum([
  'mcq_text',
  'find_error',
  'who_said_what',
  'zhumbak',
  'retelling',
  'math_find_error',
  'numeric',
  'riddle',
  'error_hunt',
  'investigation',
  'order',
  'match',
  'cloze',
]);
export type TaskFormat = z.infer<typeof TaskFormat>;

/** Closed formats are checked by code on the device; open ones by AI at sync. */
export const CLOSED_FORMATS = ['mcq_text', 'find_error', 'who_said_what', 'math_find_error', 'numeric', 'riddle', 'error_hunt', 'order', 'match', 'cloze'] as const;
export const OPEN_FORMATS = ['zhumbak', 'retelling', 'investigation'] as const;

// ---------------------------------------------------------------------------
// Skill
// ---------------------------------------------------------------------------

export const Skill = z.strictObject({
  id: Id,
  module: ModuleName,
  title: z.string().min(1),
  topic: z.string().min(1),
});
export type Skill = z.infer<typeof Skill>;

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

/**
 * A selectable item. For choice formats it is an answer option; for
 * find-error formats it is a fragment of the text (a sentence or a solution
 * step) that the student can tap.
 */
export const Option = z.strictObject({
  id: Id,
  text: z.string().min(1),
});
export type Option = z.infer<typeof Option>;

const Options = z
  .array(Option)
  .min(2)
  .refine((opts) => new Set(opts.map((o) => o.id)).size === opts.length, {
    message: 'option ids must be unique',
  });

/** Criteria the AI uses to grade an open answer on a 0-10 scale. */
export const Rubric = z.strictObject({
  criteria: z.array(z.string().min(1)).min(1),
});
export type Rubric = z.infer<typeof Rubric>;

const taskBaseShape = {
  id: Id,
  lang: Lang,
  module: ModuleName,
  skillIds: z.array(Id).min(1),
  /**
   * Hidden difficulty on the same 0..1 scale as skill mastery
   * (0 = trivial, 1 = hardest). Never shown to the student.
   */
  difficulty: z.number().min(0).max(1),
  body: z.string().min(1),
  question: z.string().min(1),
  explanation: z.string().min(1),
  /**
   * The phrase of `body` where the answer lies, word for word. Optional: the
   * worked example marks it in yellow, and skips that step without it.
   */
  evidence: z.string().min(1).max(300).optional(),
  version: z.number().int().positive(),
};

/** Pick one option; `answerKey` is the id of the correct option. */
const choiceTask = <F extends 'mcq_text' | 'who_said_what'>(format: F) =>
  z
    .strictObject({
      ...taskBaseShape,
      format: z.literal(format),
      options: Options,
      answerKey: Id,
    })
    .refine((t) => t.options.some((o) => o.id === t.answerKey), {
      message: 'answerKey must reference an option id',
      path: ['answerKey'],
    });

/**
 * A riddle: numbered facts, up to three hints opened one by one, then one
 * option. Hints cost nothing: they only show how the student got there.
 */
export const RiddleTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('riddle'),
    facts: z.array(z.string().min(1)).min(1).max(8),
    hints: z.array(z.string().min(1)).min(1).max(3),
    options: Options,
    answerKey: Id,
  })
  .refine((t) => t.options.some((o) => o.id === t.answerKey), {
    message: 'answerKey must reference an option id',
    path: ['answerKey'],
  });

/** Tap the wrong fragment; `errorLocation` is the id of that fragment. */
const findErrorTask = <F extends 'find_error' | 'math_find_error'>(format: F) =>
  z
    .strictObject({
      ...taskBaseShape,
      format: z.literal(format),
      options: Options,
      errorLocation: Id,
      /** Strategy hints of this task (methods M7); without them the topic's own are used. */
      hints: z.array(z.string().min(1).max(200)).max(3).optional(),
    })
    .refine((t) => t.options.some((o) => o.id === t.errorLocation), {
      message: 'errorLocation must reference an option id',
      path: ['errorLocation'],
    });

/** Free-text answer graded by AI against the rubric. */
const openTask = <F extends 'zhumbak' | 'retelling'>(format: F) =>
  z.strictObject({
    ...taskBaseShape,
    format: z.literal(format),
    rubric: Rubric,
  });

export const McqTextTask = choiceTask('mcq_text');
export const WhoSaidWhatTask = choiceTask('who_said_what');
export const FindErrorTask = findErrorTask('find_error');
export const MathFindErrorTask = findErrorTask('math_find_error');
export const ZhumbakTask = openTask('zhumbak');
export const RetellingTask = openTask('retelling');

/** A number typed on the keypad; right within `tolerance`. */
export const NumericTask = z.strictObject({
  ...taskBaseShape,
  format: z.literal('numeric'),
  answer: z.number().finite(),
  tolerance: z.number().min(0).default(0),
  unit: z.string().min(1).max(12).optional(),
  /** Strategy hints of this task (methods M7); without them the topic's own are used. */
  hints: z.array(z.string().min(1).max(200)).max(3).optional(),
});

export const ErrorKind = z.enum(['fact', 'logic']);
export type ErrorKind = z.infer<typeof ErrorKind>;

/**
 * Check a text against a reference: `body` is the reference, `options` are
 * the sentences of the text, `errors` the wrong ones with their kind. Easy
 * ones hold only factual errors, harder ones logical ones too.
 */
export const ErrorHuntTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('error_hunt'),
    options: Options,
    errors: z.array(z.strictObject({ id: Id, kind: ErrorKind })).min(1),
  })
  .refine((t) => t.errors.every((e) => t.options.some((o) => o.id === e.id)), {
    message: 'every error must reference an option id',
    path: ['errors'],
  })
  .refine((t) => new Set(t.errors.map((e) => e.id)).size === t.errors.length, { message: 'error ids must be unique', path: ['errors'] })
  .refine((t) => t.errors.length < t.options.length, { message: 'some sentences must be right', path: ['errors'] });

export const Suspect = z.strictObject({
  id: Id,
  name: z.string().min(1).max(40),
  role: z.string().min(1).max(80),
  /** The suspect's own words, one card: sentences shown one after another. */
  testimony: z.array(z.string().min(1)).min(1).max(12),
});
export type Suspect = z.infer<typeof Suspect>;

/**
 * An investigation: a case, one testimony per suspect, the culprit. The
 * student names a suspect (checked by code at once) and proves it in words
 * (graded by AI against the rubric).
 */
export const InvestigationTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('investigation'),
    title: z.string().min(1).max(80),
    suspects: z.array(Suspect).min(2).max(4),
    culprit: Id,
    rubric: Rubric,
  })
  .refine((t) => t.suspects.some((s) => s.id === t.culprit), { message: 'culprit must be a suspect', path: ['culprit'] })
  .refine((t) => new Set(t.suspects.map((s) => s.id)).size === t.suspects.length, { message: 'suspect ids must be unique', path: ['suspects'] });

/**
 * Put in order (methods v2): steps of a solution or events of a text.
 * `items` are shown shuffled; `answerOrder` is the right order of their ids.
 * A point per right neighbour pair, so one swap still earns most of it.
 */
export const OrderTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('order'),
    items: Options.refine((o) => o.length >= 3 && o.length <= 7, { message: 'order takes 3 to 7 items' }),
    answerOrder: z.array(Id),
  })
  .refine((t) => t.answerOrder.length === t.items.length && new Set(t.answerOrder).size === t.items.length && t.answerOrder.every((id) => t.items.some((i) => i.id === id)), {
    message: 'answerOrder must be a permutation of the item ids',
    path: ['answerOrder'],
  });

/**
 * Match pairs: term — definition, graph — description, statement — fact or
 * opinion. `right` may hold one or two extra options; a point per right pair.
 */
export const MatchTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('match'),
    left: Options.refine((o) => o.length <= 6, { message: 'match takes 2 to 6 pairs' }),
    right: Options.refine((o) => o.length <= 8, { message: 'at most 8 options on the right' }),
    pairs: z.array(z.strictObject({ left: Id, right: Id })),
  })
  .refine(
    (t) =>
      t.pairs.length === t.left.length &&
      t.left.every((l) => t.pairs.some((p) => p.left === l.id)) &&
      t.pairs.every((p) => t.right.some((r) => r.id === p.right)) &&
      new Set(t.pairs.map((p) => p.right)).size === t.pairs.length &&
      t.right.length >= t.left.length,
    { message: 'every left option needs exactly one right option, each right used once', path: ['pairs'] },
  );

/**
 * Fill the gaps: `body` holds {{id}} for each blank; each blank offers a few
 * words or numbers. A point per right blank. Also a «faded» worked example:
 * a solution with its last step left blank.
 */
export const ClozeTask = z
  .strictObject({
    ...taskBaseShape,
    format: z.literal('cloze'),
    blanks: z
      .array(z.strictObject({ id: Id, options: z.array(z.string().min(1).max(60)).min(2).max(4), answer: z.string().min(1) }))
      .min(1)
      .max(5),
  })
  .refine((t) => t.blanks.every((b) => b.options.includes(b.answer) && new Set(b.options).size === b.options.length), {
    message: 'each blank answer must be one of its distinct options',
    path: ['blanks'],
  })
  .refine((t) => t.blanks.every((b) => t.body.includes(`{{${b.id}}}`)) && new Set(t.blanks.map((b) => b.id)).size === t.blanks.length, {
    message: 'every blank must appear once in the body as {{id}}',
    path: ['body'],
  });

export const Task = z.discriminatedUnion('format', [
  McqTextTask,
  FindErrorTask,
  WhoSaidWhatTask,
  ZhumbakTask,
  RetellingTask,
  MathFindErrorTask,
  NumericTask,
  RiddleTask,
  ErrorHuntTask,
  InvestigationTask,
  OrderTask,
  MatchTask,
  ClozeTask,
]);
export type Task = z.infer<typeof Task>;
export type ChoiceTask = Extract<Task, { format: 'mcq_text' | 'who_said_what' | 'riddle' }>;
export type FindErrorTaskT = Extract<Task, { format: 'find_error' | 'math_find_error' }>;
export type NumericTaskT = Extract<Task, { format: 'numeric' }>;
export type ErrorHuntTaskT = Extract<Task, { format: 'error_hunt' }>;
export type InvestigationTaskT = Extract<Task, { format: 'investigation' }>;
export type OrderTaskT = Extract<Task, { format: 'order' }>;
export type MatchTaskT = Extract<Task, { format: 'match' }>;
export type ClozeTaskT = Extract<Task, { format: 'cloze' }>;
export type ClosedTask = ChoiceTask | FindErrorTaskT | NumericTaskT | ErrorHuntTaskT | OrderTaskT | MatchTaskT | ClozeTaskT;
export type OpenTask = Extract<Task, { format: 'zhumbak' | 'retelling' | 'investigation' }>;

export function isClosedTask(task: Task): task is ClosedTask {
  return (CLOSED_FORMATS as readonly string[]).includes(task.format);
}

// ---------------------------------------------------------------------------
// Pack
// ---------------------------------------------------------------------------

export const Pack = z.strictObject({
  id: Id,
  studentId: Id,
  createdAt: IsoDateTime,
  profileVersion: z.number().int().nonnegative(),
  tasks: z.array(Task),
  /** Who chose the new tasks: the AI (checked by code) or code alone. */
  selectedBy: z.enum(['ai', 'code']).optional(),
  /** Short note from the AI for the student: why these tasks. No levels or numbers. */
  rationale: z.string().min(1).max(300).optional(),
});
export type Pack = z.infer<typeof Pack>;

// ---------------------------------------------------------------------------
// Answers and the append-only log
// ---------------------------------------------------------------------------

export const MAX_FREE_TEXT = 4000;

/**
 * Retrieval practice and confidence, both optional so older clients stay valid:
 * - `recall`: what the student wrote in their own words before the options
 *   appeared (may be empty: asked but skipped). The server compares it with
 *   the right answer itself (recallVerdict); a verdict is never sent.
 * - `confidence`: said before answering — sure, think, guess.
 */
export const Confidence = z.enum(['sure', 'think', 'guess']);
export type Confidence = z.infer<typeof Confidence>;
const recall = z.string().max(500).optional();
const confidence = Confidence.optional();

export const Answer = z.discriminatedUnion('type', [
  /** `hintsUsed`: riddle hints opened before answering; absent when none (and from older clients). */
  z.strictObject({ type: z.literal('choice'), optionId: Id, hintsUsed: z.number().int().min(1).max(3).optional(), recall, confidence }),
  z.strictObject({ type: z.literal('free_text'), text: z.string().min(1).max(MAX_FREE_TEXT) }),
  /**
   * Self-explanation: after a right closed answer the app sometimes asks
   * «почему?». `entryId` is that answer; the AI checks the reasoning. It is
   * logged as its own entry and never counts as a second answer to the task.
   */
  z.strictObject({ type: z.literal('explanation'), entryId: z.uuid(), text: z.string().min(1).max(MAX_FREE_TEXT) }),
  z.strictObject({ type: z.literal('error_ref'), location: Id, recall, confidence, hintsUsed: z.number().int().min(1).max(3).optional() }),
  z.strictObject({ type: z.literal('number'), value: z.number().finite(), confidence, hintsUsed: z.number().int().min(1).max(3).optional() }),
  z.strictObject({
    type: z.literal('error_set'),
    locations: z
      .array(Id)
      .max(40)
      .refine((l) => new Set(l).size === l.length, { message: 'locations must be unique' }),
    confidence,
  }),
  z.strictObject({ type: z.literal('verdict'), suspectId: Id, text: z.string().min(1).max(MAX_FREE_TEXT) }),
  /** Order: the item ids as the student put them. */
  z.strictObject({ type: z.literal('sequence'), ids: z.array(Id).min(1).max(10), confidence }),
  /** Match: one right option per left one. */
  z.strictObject({ type: z.literal('pairs'), pairs: z.array(z.strictObject({ left: Id, right: Id })).min(1).max(10), confidence }),
  /** Cloze: the chosen word for each blank id. */
  z.strictObject({ type: z.literal('fill'), values: z.record(Id, z.string().max(60)), confidence }),
]);
export type Answer = z.infer<typeof Answer>;

/** Which answer type each format expects. */
export const ANSWER_TYPE_BY_FORMAT = {
  mcq_text: 'choice',
  who_said_what: 'choice',
  find_error: 'error_ref',
  math_find_error: 'error_ref',
  zhumbak: 'free_text',
  retelling: 'free_text',
  numeric: 'number',
  riddle: 'choice',
  error_hunt: 'error_set',
  investigation: 'verdict',
  order: 'sequence',
  match: 'pairs',
  cloze: 'fill',
} as const satisfies Record<TaskFormat, Answer['type']>;

export const EntryStatus = z.enum(['pending', 'checked']);
export type EntryStatus = z.infer<typeof EntryStatus>;

/**
 * One answer in the local log. The log is append-only: entries are never
 * edited or removed on the device. `id` is a UUID and is the idempotency
 * key on the server.
 */
export const AnswerLogEntry = z.strictObject({
  id: z.uuid(),
  taskId: Id,
  packId: Id,
  answer: Answer,
  answeredAt: IsoDateTime,
  mode: z.enum(['online', 'offline']),
  /** Score from the on-device check; null for open tasks. */
  localScore: z.number().min(0).nullable(),
  status: EntryStatus,
});
export type AnswerLogEntry = z.infer<typeof AnswerLogEntry>;

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export const SkillState = z.strictObject({
  skillId: Id,
  /** Estimated skill level, 0..1. */
  mastery: z.number().min(0).max(1),
  /** How unsure the estimate is, 0..1 (1 = we know nothing yet). */
  uncertainty: z.number().min(0).max(1),
  nextReviewAt: IsoDateTime,
  /** SM-2 ease factor, >= 1.3. */
  ease: z.number().min(1.3),
  /** SM-2: number of successful reviews in a row. */
  repetitions: z.number().int().nonnegative(),
  /** SM-2: current interval in days (0 before the first review). */
  intervalDays: z.number().int().nonnegative(),
});
export type SkillState = z.infer<typeof SkillState>;

export const Profile = z.strictObject({
  studentId: Id,
  skills: z.array(SkillState),
  version: z.number().int().nonnegative(),
  updatedAt: IsoDateTime,
});
export type Profile = z.infer<typeof Profile>;

// ---------------------------------------------------------------------------
// AI grade
// ---------------------------------------------------------------------------

export const Verdict = z.enum(['met', 'partial', 'missing']);
export type Verdict = z.infer<typeof Verdict>;

/**
 * The only shape accepted from the model: a verdict per rubric criterion and
 * words for the student. There is no score in it: code counts the score
 * (see grading.ts). Extra keys are dropped, not refused: the model sometimes
 * adds an empty one, and at temperature 0 it would do so on every retry,
 * leaving the answer pending for good. Nothing outside these keys is used.
 */
export const AiGradeReply = z.object({
  /** false: the answer is not about the task (empty talk, another topic, an attempt to steer the grader). */
  onTopic: z.boolean(),
  criteria: z
    .array(z.object({ index: z.number().int().positive(), verdict: Verdict, note: z.string().trim().min(1).max(1000) }))
    .min(1),
  errorType: z.string().min(1).max(64),
  feedback: z.string().trim().min(1).max(1000),
  /** Optional: a grade without advice is still a grade. */
  nextStep: z.string().trim().min(1).max(1000).optional(),
});
export type AiGradeReply = z.infer<typeof AiGradeReply>;

export const CriterionResult = z.strictObject({
  /** The criterion as it was in the rubric: the task may be gone from the device later. */
  text: z.string().min(1),
  verdict: Verdict,
  note: z.string().min(1),
});
export type CriterionResult = z.infer<typeof CriterionResult>;

/** A stored grade. `criteria` and `nextStep` are absent in grades given before the per-criterion grading. */
export const AiGrade = z.strictObject({
  score: z.number().int().min(0).max(10),
  errorType: z.string().min(1).max(64),
  feedback: z.string().min(1).max(1000),
  criteria: z.array(CriterionResult).min(1).optional(),
  nextStep: z.string().min(1).optional(),
});
export type AiGrade = z.infer<typeof AiGrade>;

/**
 * The AI's choice for the next pack: ids from the candidates code offered,
 * plus a short note for the student. Code checks every id before use.
 */
export const AiPackChoice = z.strictObject({
  taskIds: z.array(Id).max(20),
  rationale: z.string().min(1).max(300),
});
export type AiPackChoice = z.infer<typeof AiPackChoice>;

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

/** The longest plan of the day: about 50 minutes at 5 minutes an item (12.10). */
export const MAX_PLAN_SIZE = 10;

export const SyncRequest = z.strictObject({
  studentId: Id,
  profileVersion: z.number().int().nonnegative(),
  log: z.array(AnswerLogEntry).max(1000),
  /**
   * The pack on the device right now (an issued pack or the diagnostic).
   * Its unanswered tasks are carried into the next pack. Optional, so older
   * clients stay valid; without it the server uses the latest issued pack.
   */
  currentPackId: Id.optional(),
  /** Language the student learns in. Optional, so older clients stay valid: Russian without it. */
  lang: Lang.optional(),
  /**
   * Minutes to add to UTC for the device's local time (UTC+5 → 300), so the
   * daily plan and review dates follow the student's midnight. Optional:
   * without it the server uses Kazakhstan time.
   */
  tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
  /** The student's daily goal: items in the plan of the day. Optional: 4 without it. */
  planSize: z.number().int().min(1).max(MAX_PLAN_SIZE).optional(),
});
export type SyncRequest = z.infer<typeof SyncRequest>;

// ---------------------------------------------------------------------------
// Daily plan
// ---------------------------------------------------------------------------

/**
 * One item of the day: a review of a due topic, practice of a weak topic
 * (both answered in that day's review pack), the current step of a route,
 * or one zhumbak of the library.
 */
export const PlanItemKind = z.enum(['review', 'topic', 'step', 'zhumbak']);
export type PlanItemKind = z.infer<typeof PlanItemKind>;

export const PlanItem = z.strictObject({
  /** Candidate id: review:<skill>, topic:<skill>, step:<route>:<step>, zhumbak:<task>. */
  id: Id,
  kind: PlanItemKind,
  module: ModuleName,
  skillId: Id.optional(),
  routeId: Id.optional(),
  stepId: Id.optional(),
  taskId: Id.optional(),
});
export type PlanItem = z.infer<typeof PlanItem>;

export const DailyPlan = z.strictObject({
  /** Local day of the student (days since 1970-01-01). */
  day: z.number().int().nonnegative(),
  lang: Lang,
  items: z.array(PlanItem).max(MAX_PLAN_SIZE),
  /** The student's daily goal the plan was built for (1 to MAX_PLAN_SIZE items, from the minutes a day); absent in plans made before the goal, which had 4. */
  size: z.number().int().min(1).max(MAX_PLAN_SIZE).optional(),
  selectedBy: z.enum(['ai', 'code']),
  /** A short note for the student from the AI; code drops it if it shows numbers or levels. */
  rationale: z.string().min(1).max(300).optional(),
});
export type DailyPlan = z.infer<typeof DailyPlan>;

/** The AI's choice of the day: candidate ids code offered, plus a note. Code checks every id. */
export const AiPlanChoice = z.strictObject({
  itemIds: z.array(Id).max(20),
  rationale: z.string().min(1).max(300),
});
export type AiPlanChoice = z.infer<typeof AiPlanChoice>;

/** Review of an open answer. `grade` stays null until the AI has checked it. */
export const Review = z.strictObject({
  entryId: z.uuid(),
  taskId: Id,
  status: EntryStatus,
  grade: AiGrade.nullable(),
});
export type Review = z.infer<typeof Review>;

export const SyncResponse = z.strictObject({
  profile: Profile,
  reviews: z.array(Review),
  pack: Pack,
  /** Today's plan; optional, so a response without it stays valid. */
  plan: DailyPlan.optional(),
});
export type SyncResponse = z.infer<typeof SyncResponse>;
