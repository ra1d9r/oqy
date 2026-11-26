import type { Profile, Task } from '../src/contracts';

const base = {
  lang: 'ru',
  module: 'reading',
  skillIds: ['read.comprehension'],
  difficulty: 0.5,
  body: 'Короткий текст.',
  question: 'Вопрос?',
  explanation: 'Разбор.',
  version: 1,
} satisfies Partial<Task>;

const twoOptions = [
  { id: 'a', text: 'Первый' },
  { id: 'b', text: 'Второй' },
];

export const validTasks: Record<Task['format'], Task> = {
  mcq_text: { ...base, id: 't-mcq', format: 'mcq_text', options: twoOptions, answerKey: 'a' },
  who_said_what: {
    ...base,
    id: 't-who',
    format: 'who_said_what',
    options: [
      { id: 'aigerim', text: 'Айгерим' },
      { id: 'timur', text: 'Тимур' },
    ],
    answerKey: 'timur',
  },
  find_error: {
    ...base,
    id: 't-fe',
    format: 'find_error',
    options: [
      { id: 's1', text: 'Первое предложение.' },
      { id: 's2', text: 'Второе предложение с ошибкой.' },
    ],
    errorLocation: 's2',
  },
  math_find_error: {
    ...base,
    id: 't-mfe',
    module: 'math',
    skillIds: ['math.reasoning'],
    format: 'math_find_error',
    options: [
      { id: 'step1', text: '2 + 3 = 5' },
      { id: 'step2', text: '5 × 2 = 12' },
    ],
    errorLocation: 'step2',
  },
  zhumbak: {
    ...base,
    id: 't-zh',
    format: 'zhumbak',
    rubric: { criteria: ['Назван ответ', 'Есть опора на текст'] },
  },
  retelling: {
    ...base,
    id: 't-rt',
    format: 'retelling',
    rubric: { criteria: ['Передана главная мысль'] },
  },
  numeric: { ...base, id: 't-num', module: 'math', skillIds: ['math.reasoning'], format: 'numeric', answer: 21600, tolerance: 0, unit: '₸' },
  riddle: { ...base, id: 't-rid', format: 'riddle', facts: ['Первый факт.'], hints: ['Подсказка.'], options: twoOptions, answerKey: 'b' },
  error_hunt: {
    ...base,
    id: 't-eh',
    format: 'error_hunt',
    options: [
      { id: 's1', text: 'Верно.' },
      { id: 's2', text: 'Ошибка в факте.' },
      { id: 's3', text: 'Ошибка в логике.' },
    ],
    errors: [
      { id: 's2', kind: 'fact' },
      { id: 's3', kind: 'logic' },
    ],
  },
  investigation: {
    ...base,
    id: 't-inv',
    format: 'investigation',
    title: 'Дело',
    suspects: [
      { id: 'a', name: 'Ерасыл', role: 'ученик', testimony: ['Я ушёл в 15:00.'] },
      { id: 'b', name: 'Дана', role: 'ученица', testimony: ['Я видела Ерасыла в 16:05.'] },
    ],
    culprit: 'a',
    rubric: { criteria: ['Назван виновный', 'Названо противоречие'] },
  },
  order: {
    ...base,
    id: 't-ord',
    format: 'order',
    items: [
      { id: 'i1', text: 'Сложить числа.' },
      { id: 'i2', text: 'Разделить сумму на их количество.' },
      { id: 'i3', text: 'Записать ответ.' },
      { id: 'i4', text: 'Проверить, что ответ между наименьшим и наибольшим.' },
    ],
    answerOrder: ['i1', 'i2', 'i3', 'i4'],
  },
  match: {
    ...base,
    id: 't-mat',
    format: 'match',
    left: [
      { id: 'l1', text: 'В Астане 1 млн жителей.' },
      { id: 'l2', text: 'Астана — самый красивый город.' },
    ],
    right: [
      { id: 'fact', text: 'Факт' },
      { id: 'opinion', text: 'Мнение' },
    ],
    pairs: [
      { left: 'l1', right: 'fact' },
      { left: 'l2', right: 'opinion' },
    ],
  },
  cloze: {
    ...base,
    id: 't-clz',
    format: 'cloze',
    body: 'Цена 2000 ₸, скидка 10 %. Скидка — {{b1}} ₸, новая цена — {{b2}} ₸.',
    blanks: [
      { id: 'b1', options: ['20', '200', '2000'], answer: '200' },
      { id: 'b2', options: ['1800', '1990', '2200'], answer: '1800' },
    ],
  },
};

export function makeTask(overrides: Partial<Task> & { id: string }): Task {
  return { ...validTasks.mcq_text, ...overrides } as Task;
}

export const validProfile: Profile = {
  studentId: 'stu-1',
  version: 0,
  updatedAt: '2026-11-25T10:00:00.000Z',
  skills: [
    {
      skillId: 'read.comprehension',
      mastery: 0.5,
      uncertainty: 1,
      nextReviewAt: '2026-11-25T10:00:00.000Z',
      ease: 2.5,
      repetitions: 0,
      intervalDays: 0,
    },
  ],
};
