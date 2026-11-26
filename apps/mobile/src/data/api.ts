import { useCallback, useEffect, useState } from 'react';
import * as mock from './mock';
import type { Book, Review, TaskItem } from './schema';

/**
 * Read layer. Today it resolves mocks after a short delay so screens show
 * their loading state; later each function becomes a supabase-js query on the
 * table of the same name (see schema.ts). Screens call only this module.
 */

const LATENCY_MS = 350;

const later = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));

export class OfflineError extends Error {
  constructor() {
    super('offline');
  }
}

export const api = {
  tasks: () => later(mock.tasks),
  books: () => later(mock.books),
  achievements: () => later(mock.achievements),
  /** Needs the network unless the book is downloaded. */
  book: (id: string, opts: { online: boolean; downloaded: boolean }) => {
    if (!opts.online && !opts.downloaded) return Promise.reject(new OfflineError());
    const book = mock.books.find((b) => b.id === id);
    return book ? later(book) : Promise.reject(new Error('not found'));
  },
};

export function taskItems(taskId: string): TaskItem[] {
  return mock.taskItems.filter((i) => i.task_id === taskId).sort((a, b) => a.position - b.position);
}

export function taskItem(id: string): TaskItem | undefined {
  return mock.taskItems.find((i) => i.id === id);
}

export function bookById(id: string): Book | undefined {
  return mock.books.find((b) => b.id === id);
}

/** Figma review for the garden; for the other items it is built from the answer. */
export function reviewFor(item: TaskItem, correct: boolean): Review {
  const fixed = mock.reviews.find((r) => r.id === item.review_id);
  if (fixed && correct) return fixed;
  const right = item.options.find((o) => o.id === item.correct_option_id);
  if (correct) {
    return {
      id: `review-${item.id}`,
      title: 'Мысль на месте!',
      score: 10,
      max_score: 10,
      for_what: `За разбор «${item.text_title}»`,
      strength: ['Ответ найден прямо в тексте.', 'Ты не поддалась на лишние варианты.'],
      gap: ['Попробуй объяснить ответ одной фразой:', 'так вывод станет крепче.'],
      advice_title: 'Попробуй формулу',
      advice: ['Причина → деталь из текста → вывод.'],
      next_task_id: null,
    };
  }
  return {
    id: `review-${item.id}-miss`,
    title: 'Почти получилось',
    score: 3,
    max_score: 10,
    for_what: `За разбор «${item.text_title}»`,
    strength: ['Ты дочитала текст до конца', 'и выбрала ответ сама.'],
    gap: [`Верный ответ: «${right?.text ?? ''}».`, 'Подсказка всегда есть в тексте.'],
    advice_title: 'Вернись к тексту',
    advice: ['Найди предложение, где есть ответ,', 'и сравни его с каждым вариантом.'],
    next_task_id: null,
  };
}

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; offline: boolean; retry: () => void }
  | { status: 'ready'; data: T; reload: () => void };

/** Loads once, exposes loading / error / ready for StateView. */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): LoadState<T> {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const again = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    load().then(
      (data) => alive && setState({ status: 'ready', data, reload: again }),
      (err: unknown) => alive && setState({ status: 'error', offline: err instanceof OfflineError, retry: again }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, ...deps]);

  return state;
}
