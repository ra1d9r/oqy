import { describe, expect, it } from 'vitest';
import type { Knowledge, TopicKnowledge } from '@orleu/core';
import { levelOf, parentReport } from '../src/logic/report';

const topic = (skillId: string, rate: number | null, weight = 2, module: 'reading' | 'math' = 'reading'): TopicKnowledge => ({ skillId, module, rate, weight });
const knowledge = (topics: TopicKnowledge[], reading: number | null, math: number | null): Knowledge => ({
  topics,
  subjects: { reading: { rate: reading, understanding: null, aiScores: 0 }, math: { rate: math, understanding: null, aiScores: 0 } },
  overall: { rate: null, understanding: null, aiScores: 0 },
  events: [],
  snapshots: [],
});
const none = { reading: { score: 0, max: 0 }, math: { score: 0, max: 0 } };

describe('parent report', () => {
  it('puts a rate into plain words', () => {
    expect([null, 0, 39.9, 40, 59, 60, 79, 80, 100].map(levelOf)).toEqual([null, 'help', 'help', 'gaps', 'gaps', 'good', 'good', 'strong', 'strong']);
  });

  it('is empty before the first answer', () => {
    const r = parentReport({ answers: 0, knowledge: knowledge([], null, null), week: null, streak: { current: 0, best: 0 }, start: none });
    expect(r.empty).toBe(true);
    expect(r.week).toEqual({ activeDays: 0, answers: 0, stepsPassed: 0 });
    expect(r.subjects.reading).toEqual({ rate: null, level: null, start: null });
  });

  it('lists the best topics and the weakest ones, only with enough evidence', () => {
    const topics = [topic('a', 90), topic('b', 70), topic('c', 65), topic('d', 61), topic('e', 30), topic('f', 50), topic('g', 10, 0.2), topic('h', null, 0)];
    const r = parentReport({ answers: 12, knowledge: knowledge(topics, 72.4, 55.6), week: null, streak: { current: 3, best: 5 }, start: none });
    expect(r.good).toEqual(['a', 'b', 'c']);
    expect(r.work).toEqual(['e', 'f']);
    expect(r.subjects.reading).toEqual({ rate: 72, level: 'good', start: null });
    expect(r.subjects.math.level).toBe('gaps');
    expect(r.streak).toEqual({ current: 3, best: 5 });
  });

  it('shows the level check only when the subject was checked', () => {
    const r = parentReport({ answers: 6, knowledge: knowledge([], 50, null), week: null, streak: { current: 1, best: 1 }, start: { reading: { score: 4, max: 6 }, math: { score: 0, max: 0 } } });
    expect(r.subjects.reading.start).toEqual({ score: 4, max: 6 });
    expect(r.subjects.math.start).toBeNull();
  });
});
