import { describe, expect, it } from 'vitest';
import {
  AiGrade,
  AnswerLogEntry,
  Pack,
  Profile,
  Skill,
  SyncRequest,
  SyncResponse,
  Task,
  TaskFormat,
} from '../src/contracts';
import { validProfile, validTasks } from './fixtures';

const entry = {
  id: '3f6c1f0e-8a4b-4c2d-9e1f-0a1b2c3d4e5f',
  taskId: 't-mcq',
  packId: 'pack-1',
  answer: { type: 'choice', optionId: 'a' },
  answeredAt: '2026-11-25T10:05:00.000Z',
  mode: 'offline',
  localScore: 1,
  status: 'checked',
};

describe('Task', () => {
  it.each(TaskFormat.options)('accepts a valid %s task', (format) => {
    expect(Task.safeParse(validTasks[format]).success).toBe(true);
  });

  it.each(TaskFormat.options)('rejects a %s task with an unknown field', (format) => {
    expect(Task.safeParse({ ...validTasks[format], extra: 1 }).success).toBe(false);
  });

  it.each(TaskFormat.options)('rejects a %s task without skills', (format) => {
    expect(Task.safeParse({ ...validTasks[format], skillIds: [] }).success).toBe(false);
  });

  it.each(TaskFormat.options)('accepts a %s task with or without evidence (older content has none)', (format) => {
    expect(Task.safeParse({ ...validTasks[format], evidence: 'фраза из текста' }).success).toBe(true);
    expect('evidence' in validTasks[format]).toBe(false);
    expect(Task.safeParse(validTasks[format]).success).toBe(true);
  });

  it('rejects empty evidence', () => {
    expect(Task.safeParse({ ...validTasks.mcq_text, evidence: '' }).success).toBe(false);
  });

  it('rejects an unknown format', () => {
    expect(Task.safeParse({ ...validTasks.mcq_text, format: 'essay' }).success).toBe(false);
  });

  it('rejects difficulty outside 0..1', () => {
    expect(Task.safeParse({ ...validTasks.mcq_text, difficulty: 1.5 }).success).toBe(false);
    expect(Task.safeParse({ ...validTasks.mcq_text, difficulty: -0.1 }).success).toBe(false);
  });

  it('rejects an unknown language', () => {
    expect(Task.safeParse({ ...validTasks.mcq_text, lang: 'en' }).success).toBe(false);
  });

  describe('mcq_text / who_said_what', () => {
    it.each(['mcq_text', 'who_said_what'] as const)('%s requires answerKey', (format) => {
      const { answerKey: _drop, ...rest } = validTasks[format] as { answerKey: string };
      expect(Task.safeParse(rest).success).toBe(false);
    });

    it.each(['mcq_text', 'who_said_what'] as const)('%s answerKey must match an option', (format) => {
      expect(Task.safeParse({ ...validTasks[format], answerKey: 'zzz' }).success).toBe(false);
    });

    it('requires at least two options', () => {
      const t = { ...validTasks.mcq_text, options: [{ id: 'a', text: 'Один' }] };
      expect(Task.safeParse(t).success).toBe(false);
    });

    it('rejects duplicate option ids', () => {
      const t = {
        ...validTasks.mcq_text,
        options: [
          { id: 'a', text: 'Один' },
          { id: 'a', text: 'Два' },
        ],
      };
      expect(Task.safeParse(t).success).toBe(false);
    });

    it('does not accept a rubric', () => {
      expect(Task.safeParse({ ...validTasks.mcq_text, rubric: { criteria: ['x'] } }).success).toBe(false);
    });
  });

  describe('find_error / math_find_error', () => {
    it.each(['find_error', 'math_find_error'] as const)('%s requires errorLocation', (format) => {
      const { errorLocation: _drop, ...rest } = validTasks[format] as { errorLocation: string };
      expect(Task.safeParse(rest).success).toBe(false);
    });

    it.each(['find_error', 'math_find_error'] as const)(
      '%s errorLocation must match a fragment',
      (format) => {
        expect(Task.safeParse({ ...validTasks[format], errorLocation: 'nope' }).success).toBe(false);
      },
    );

    it('does not accept answerKey', () => {
      expect(Task.safeParse({ ...validTasks.find_error, answerKey: 's2' }).success).toBe(false);
    });
  });

  describe('zhumbak / retelling', () => {
    it.each(['zhumbak', 'retelling'] as const)('%s requires a rubric', (format) => {
      const { rubric: _drop, ...rest } = validTasks[format] as { rubric: unknown };
      expect(Task.safeParse(rest).success).toBe(false);
    });

    it.each(['zhumbak', 'retelling'] as const)('%s rejects an empty rubric', (format) => {
      expect(Task.safeParse({ ...validTasks[format], rubric: { criteria: [] } }).success).toBe(false);
    });

    it.each(['zhumbak', 'retelling'] as const)('%s must not carry an answer key', (format) => {
      expect(Task.safeParse({ ...validTasks[format], answerKey: 'a' }).success).toBe(false);
    });
  });
});

describe('Skill', () => {
  it('accepts a valid skill', () => {
    const s = { id: 'read.locate', module: 'reading', title: 'Поиск информации', topic: 'Чтение' };
    expect(Skill.safeParse(s).success).toBe(true);
  });
  it('rejects an unknown module', () => {
    const s = { id: 'x', module: 'art', title: 'X', topic: 'Y' };
    expect(Skill.safeParse(s).success).toBe(false);
  });
});

describe('AnswerLogEntry', () => {
  it('accepts every answer type', () => {
    expect(AnswerLogEntry.safeParse(entry).success).toBe(true);
    const open = { ...entry, answer: { type: 'free_text', text: 'Ответ' }, localScore: null, status: 'pending' };
    expect(AnswerLogEntry.safeParse(open).success).toBe(true);
    const ref = { ...entry, answer: { type: 'error_ref', location: 's2' } };
    expect(AnswerLogEntry.safeParse(ref).success).toBe(true);
  });

  it('requires a UUID id', () => {
    expect(AnswerLogEntry.safeParse({ ...entry, id: 'entry-1' }).success).toBe(false);
  });

  it('requires an ISO timestamp', () => {
    expect(AnswerLogEntry.safeParse({ ...entry, answeredAt: '25.11.2026' }).success).toBe(false);
  });

  it('rejects an unknown answer type and mismatched payload', () => {
    expect(AnswerLogEntry.safeParse({ ...entry, answer: { type: 'voice', url: 'x' } }).success).toBe(false);
    expect(AnswerLogEntry.safeParse({ ...entry, answer: { type: 'choice', text: 'a' } }).success).toBe(false);
  });

  it('rejects empty or oversized free text', () => {
    const mk = (text: string) => ({ ...entry, answer: { type: 'free_text', text } });
    expect(AnswerLogEntry.safeParse(mk('')).success).toBe(false);
    expect(AnswerLogEntry.safeParse(mk('я'.repeat(5000))).success).toBe(false);
  });

  it('rejects an unknown mode or status', () => {
    expect(AnswerLogEntry.safeParse({ ...entry, mode: 'sms' }).success).toBe(false);
    expect(AnswerLogEntry.safeParse({ ...entry, status: 'done' }).success).toBe(false);
  });
});

describe('Profile', () => {
  it('accepts a valid profile', () => {
    expect(Profile.safeParse(validProfile).success).toBe(true);
  });

  it('keeps mastery within 0..1 and ease >= 1.3', () => {
    const skill = validProfile.skills[0]!;
    expect(Profile.safeParse({ ...validProfile, skills: [{ ...skill, mastery: 1.2 }] }).success).toBe(false);
    expect(Profile.safeParse({ ...validProfile, skills: [{ ...skill, ease: 1.2 }] }).success).toBe(false);
  });
});

describe('Pack', () => {
  it('accepts a pack with mixed tasks', () => {
    const pack = {
      id: 'pack-1',
      studentId: 'stu-1',
      createdAt: '2026-11-25T10:00:00.000Z',
      profileVersion: 0,
      tasks: Object.values(validTasks),
    };
    expect(Pack.safeParse(pack).success).toBe(true);
  });

  it('rejects a pack containing an invalid task', () => {
    const pack = {
      id: 'pack-1',
      studentId: 'stu-1',
      createdAt: '2026-11-25T10:00:00.000Z',
      profileVersion: 0,
      tasks: [{ ...validTasks.mcq_text, answerKey: 'nope' }],
    };
    expect(Pack.safeParse(pack).success).toBe(false);
  });
});

describe('Sync', () => {
  it('accepts a valid request and response', () => {
    expect(SyncRequest.safeParse({ studentId: 'stu-1', profileVersion: 0, log: [entry] }).success).toBe(true);
    const response = {
      profile: validProfile,
      reviews: [{ entryId: entry.id, taskId: 't-zh', status: 'pending', grade: null }],
      pack: { id: 'p2', studentId: 'stu-1', createdAt: '2026-11-25T10:00:00.000Z', profileVersion: 1, tasks: [] },
    };
    expect(SyncResponse.safeParse(response).success).toBe(true);
  });

  it('rejects a request with an invalid log entry', () => {
    const bad = { studentId: 'stu-1', profileVersion: 0, log: [{ ...entry, id: 'x' }] };
    expect(SyncRequest.safeParse(bad).success).toBe(false);
  });
});

describe('AiGrade', () => {
  const grade = { score: 7, errorType: 'incomplete', feedback: 'Хорошо, но не хватает опоры на текст.' };

  it('accepts a valid grade', () => {
    expect(AiGrade.safeParse(grade).success).toBe(true);
  });

  it('rejects out-of-range or fractional scores', () => {
    expect(AiGrade.safeParse({ ...grade, score: 11 }).success).toBe(false);
    expect(AiGrade.safeParse({ ...grade, score: -1 }).success).toBe(false);
    expect(AiGrade.safeParse({ ...grade, score: 7.5 }).success).toBe(false);
    expect(AiGrade.safeParse({ ...grade, score: '7' }).success).toBe(false);
  });

  it('rejects extra or missing fields', () => {
    expect(AiGrade.safeParse({ ...grade, mastery: 1 }).success).toBe(false);
    const { feedback: _drop, ...rest } = grade;
    expect(AiGrade.safeParse(rest).success).toBe(false);
  });
});
