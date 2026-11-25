import { describe, expect, it } from 'vitest';
import { AiGrade, AiGradeReply, NOTE_CHARS, gradeFromReply, scoreFromVerdicts, type Verdict } from '../src';

const rubric = { criteria: ['Назван Арман', 'Указано противоречие', 'Опора на текст', 'Связный ответ'] };
const reply = (verdicts: Verdict[], patch: Partial<AiGradeReply> = {}): AiGradeReply => ({
  onTopic: true,
  criteria: verdicts.map((verdict, i) => ({ index: i + 1, verdict, note: `Заметка ${i + 1}` })),
  errorType: 'none',
  feedback: 'Верно назван Арман.',
  nextStep: 'Приведи слова текста.',
  ...patch,
});

describe('scoreFromVerdicts', () => {
  it('counts met as 1 and partial as a half, out of 10', () => {
    expect(scoreFromVerdicts(['met', 'met', 'met', 'met'])).toBe(10);
    expect(scoreFromVerdicts(['met', 'met', 'met', 'partial'])).toBe(9);
    expect(scoreFromVerdicts(['met', 'met', 'missing', 'missing'])).toBe(5);
    expect(scoreFromVerdicts(['partial', 'missing', 'missing', 'missing'])).toBe(1);
    expect(scoreFromVerdicts(['missing', 'missing', 'missing', 'missing'])).toBe(0);
    expect(scoreFromVerdicts(['met', 'partial', 'missing'])).toBe(5);
    expect(scoreFromVerdicts([])).toBe(0);
  });

  it('gives 10 only when every criterion is met, however many there are', () => {
    for (let n = 1; n <= 40; n++) {
      const all: Verdict[] = Array.from({ length: n }, () => 'met');
      expect(scoreFromVerdicts(all)).toBe(10);
      expect(scoreFromVerdicts([...all.slice(1), 'partial'])).toBeLessThan(10);
    }
  });
});

describe('gradeFromReply', () => {
  it('builds a valid grade with the criteria of the rubric', () => {
    const grade = gradeFromReply(reply(['met', 'met', 'partial', 'missing']), rubric)!;
    expect(AiGrade.safeParse(grade).success).toBe(true);
    expect(grade.score).toBe(6);
    expect(grade.criteria).toEqual([
      { text: 'Назван Арман', verdict: 'met', note: 'Заметка 1' },
      { text: 'Указано противоречие', verdict: 'met', note: 'Заметка 2' },
      { text: 'Опора на текст', verdict: 'partial', note: 'Заметка 3' },
      { text: 'Связный ответ', verdict: 'missing', note: 'Заметка 4' },
    ]);
    expect(grade.nextStep).toBe('Приведи слова текста.');
  });

  it('matches criteria by index, not by order', () => {
    const r = reply(['met', 'missing', 'missing', 'missing']);
    const grade = gradeFromReply({ ...r, criteria: [...r.criteria].reverse() }, rubric)!;
    expect(grade.criteria!.map((c) => c.verdict)).toEqual(['met', 'missing', 'missing', 'missing']);
  });

  it('drops a reply that does not match the rubric', () => {
    const r = reply(['met', 'met', 'met', 'met']);
    const [first] = r.criteria;
    expect(gradeFromReply({ ...r, criteria: r.criteria.slice(1) }, rubric)).toBeNull();
    expect(gradeFromReply({ ...r, criteria: [...r.criteria, { ...first!, index: 5 }] }, rubric)).toBeNull();
    // A repeated index, with the count still right.
    expect(gradeFromReply({ ...r, criteria: [first!, first!, r.criteria[2]!, r.criteria[3]!] }, rubric)).toBeNull();
    // A repeat on top of the full set.
    expect(gradeFromReply({ ...r, criteria: [...r.criteria, { ...first!, verdict: 'missing' }] }, rubric)).toBeNull();
    // An index outside the rubric.
    expect(gradeFromReply({ ...r, criteria: r.criteria.map((c) => ({ ...c, index: c.index + 1 })) }, rubric)).toBeNull();
  });

  it('an answer that is not about the task gets 0, whatever the verdicts say', () => {
    const grade = gradeFromReply(reply(['met', 'met', 'met', 'met'], { onTopic: false, errorType: 'none' }), rubric)!;
    expect(grade.score).toBe(0);
    expect(grade.errorType).toBe('off_topic');
    expect(grade.criteria!.every((c) => c.verdict === 'missing')).toBe(true);
  });

  it('grades a reply without advice', () => {
    const { nextStep: _drop, ...rest } = reply(['met', 'met', 'met', 'met']);
    const grade = gradeFromReply(AiGradeReply.parse(rest), rubric)!;
    expect(grade.score).toBe(10);
    expect('nextStep' in grade).toBe(false);
    expect(AiGrade.safeParse(grade).success).toBe(true);
  });

  it('shortens long notes instead of losing the grade', () => {
    const long = 'очень длинное пояснение '.repeat(30);
    const r = reply(['met', 'met', 'met', 'met'], { nextStep: long });
    const grade = gradeFromReply({ ...r, criteria: r.criteria.map((c) => ({ ...c, note: long })) }, rubric)!;
    expect(grade.criteria![0]!.note.length).toBeLessThanOrEqual(NOTE_CHARS);
    expect(grade.nextStep!.length).toBeLessThanOrEqual(NOTE_CHARS);
    expect(AiGrade.safeParse(grade).success).toBe(true);
  });
});

describe('AiGradeReply', () => {
  it('drops extra keys, so a score from the model has no effect', () => {
    const r = reply(['missing', 'missing', 'missing', 'missing']);
    const raw = { ...r, score: 10, criteria: r.criteria.map((c) => ({ ...c, verdict_note: '' })) };
    const parsed = AiGradeReply.parse(raw);
    expect(parsed).toEqual(r);
    expect(gradeFromReply(parsed, rubric)!.score).toBe(0);
  });

  it('is strict about verdicts and the fields it needs', () => {
    const r = reply(['met']);
    expect(AiGradeReply.safeParse(r).success).toBe(true);
    expect(AiGradeReply.safeParse({ ...r, criteria: [{ index: 1, verdict: 'excellent', note: 'x' }] }).success).toBe(false);
    expect(AiGradeReply.safeParse({ ...r, criteria: [{ index: 1, verdict: 'met', note: ' ' }] }).success).toBe(false);
    expect(AiGradeReply.safeParse({ ...r, criteria: [] }).success).toBe(false);
    const { onTopic: _drop, ...rest } = r;
    expect(AiGradeReply.safeParse(rest).success).toBe(false);
  });
});

describe('AiGrade', () => {
  it('still accepts grades given before the per-criterion grading', () => {
    expect(AiGrade.safeParse({ score: 8, errorType: 'none', feedback: 'Хорошо.' }).success).toBe(true);
  });
});
