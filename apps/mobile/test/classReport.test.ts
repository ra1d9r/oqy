import { describe, expect, it } from 'vitest';
import type { ClassOverview } from '@orleu/core';
import { classReportHtml, escapeHtml } from '../src/logic/classReport';
import { translate } from '../src/i18n';

const t = (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) => translate('ru', k, p);
const topic = (id: string) => `Тема ${id}`;

const overview = (over: Partial<ClassOverview> = {}): ClassOverview => ({
  name: '7 «А»',
  code: 'ABC234',
  assignments: [],
  students: [
    { studentId: 's1', name: 'Айгерим', answers: 12, answers7: 9, activeDays7: 4, daysSince: 0, streak: 3, reading: 41, math: 70, weak: ['read.a'], attention: 'low' },
    { studentId: 's2', name: null, answers: 0, answers7: 0, activeDays7: 0, daysSince: null, streak: 0, reading: null, math: null, weak: [], attention: 'new' },
  ],
  summary: { students: 2, active7: 1, avgReading: 41, avgMath: 70, needAttention: 1, weakTopics: [{ skillId: 'read.a', avgRate: 41, below: 1, of: 1 }] },
  ...over,
});
const html = (o = overview()) => classReportHtml({ overview: o, t, topic, date: '27 ноября', lang: 'ru' });

describe('escapeHtml', () => {
  it('turns the characters of markup into text', () => {
    expect(escapeHtml(`<b onclick="x()">'&'</b>`)).toBe('&lt;b onclick=&quot;x()&quot;&gt;&#39;&amp;&#39;&lt;/b&gt;');
  });
});

describe('class report to print', () => {
  it('is a whole page with the class, the numbers and a row per student', () => {
    const page = html();
    expect(page.startsWith('<!doctype html>')).toBe(true);
    expect(page).toContain('<h1>7 «А»</h1>');
    expect(page).toContain('ABC234');
    expect(page).toContain('Айгерим');
    expect(page).toContain('41 %');
    expect(page).toContain('Тема read.a');
    expect((page.match(/<tr class=/g) ?? []).length).toBe(2);
  });

  it('names a student who gave no name by number, and shows «—» for a level not known yet', () => {
    const page = html();
    expect(page).toContain('Ученик 2');
    expect(page).toContain('—');
  });

  it('cannot be turned into a script by a name: a student or a class called <script>', () => {
    const evil = overview({
      name: '<script>alert(1)</script>',
      students: [{ studentId: 's1', name: '<img src=x onerror=alert(1)>', answers: 1, answers7: 1, activeDays7: 1, daysSince: 0, streak: 1, reading: 50, math: null, weak: [], attention: 'ok' }],
    });
    const page = html(evil);
    expect(page).not.toContain('<script>');
    expect(page).not.toContain('<img');
    expect(page).toContain('&lt;script&gt;');
    expect(page).toContain('&lt;img src=x');
  });

  it('lists the assignments with how many students did them, and leaves the section out without any', () => {
    expect(html()).not.toContain(t('v2.teacher.tasksTitle'));
    const page = html(overview({ assignments: [{ id: 'a1', skillId: 'read.a', count: 10, createdAt: '2026-11-26T10:00:00.000Z', dueAt: null, completed: 3, of: 12 }] }));
    expect(page).toContain(t('v2.teacher.tasksTitle'));
    expect(page).toContain('3');
    expect(page).toContain('12');
  });

  it('works for an empty class too', () => {
    const page = html(overview({ students: [], summary: { students: 0, active7: 0, avgReading: null, avgMath: null, needAttention: 0, weakTopics: [] } }));
    expect(page).toContain('<tbody></tbody>');
    expect(page).toContain(t('v2.teacher.weakNone'));
  });
});
