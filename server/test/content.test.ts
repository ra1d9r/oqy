import { describe, expect, it } from 'vitest';
import { Task, isClosedTask } from '@orleu/core';
import { loadContent } from '../src/content';

describe('content', () => {
  const { skills, tasks, fixedPacks } = loadContent();

  it('every task passes the Task schema', () => {
    for (const task of tasks) expect(Task.safeParse(task).success, task.id).toBe(true);
  });

  it('has 12 Russian mcq_text tasks over the 3 reading skills', () => {
    const mcq = tasks.filter((t) => t.format === 'mcq_text' && t.lang === 'ru');
    expect(mcq).toHaveLength(12);
    expect(skills.map((s) => s.id).sort()).toEqual(['read.comprehension', 'read.critical', 'read.locate']);
    for (const skill of skills) {
      const own = mcq.filter((t) => t.skillIds.includes(skill.id));
      expect(own.length, skill.id).toBeGreaterThanOrEqual(3);
      expect(new Set(own.map((t) => t.difficulty)).size, `${skill.id} difficulties`).toBeGreaterThan(1);
    }
  });

  it('does not always put the right answer in the same position', () => {
    const keys = new Set(tasks.flatMap((t) => (t.format === 'mcq_text' ? [t.answerKey] : [])));
    expect(keys.size).toBeGreaterThanOrEqual(3);
  });

  it('has zhumbaks with rubrics at different difficulties, covering every skill', () => {
    const zh = tasks.filter((t) => t.format === 'zhumbak');
    expect(zh.length).toBeGreaterThanOrEqual(3);
    for (const t of zh) expect(t.format === 'zhumbak' && t.rubric.criteria.length, t.id).toBeGreaterThan(0);
    expect(new Set(zh.map((t) => t.difficulty)).size).toBe(zh.length);
    for (const s of skills) expect(zh.some((t) => t.skillIds.includes(s.id)), s.id).toBe(true);
  });

  it('has an 8-task closed diagnostic covering every skill', () => {
    const diag = fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!;
    expect(diag.taskIds).toHaveLength(8);
    const diagTasks = diag.taskIds.map((id) => tasks.find((t) => t.id === id)!);
    for (const t of diagTasks) expect(isClosedTask(t), t.id).toBe(true);
    for (const s of skills) expect(diagTasks.some((t) => t.skillIds.includes(s.id)), s.id).toBe(true);
    expect(new Set(diagTasks.map((t) => t.format))).toEqual(new Set(['mcq_text', 'who_said_what', 'find_error']));
  });
});
