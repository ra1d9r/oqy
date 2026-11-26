import { useCallback, useEffect, useState } from 'react';
import * as mock from './mock';
import { localAchievements, localBooks, localTasks } from './l10n';
import { kkReviews } from './mock.kk';
import type { Book, Language, Review, TaskItem } from './schema';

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
  tasks: (lang: Language) => later(localTasks(lang)),
  books: (lang: Language) => later(localBooks(lang)),
  achievements: (lang: Language) => later(localAchievements(lang)),
  /** Needs the network unless the book is downloaded. */
  book: (id: string, opts: { online: boolean; downloaded: boolean; lang: Language }) => {
    if (!opts.online && !opts.downloaded) return Promise.reject(new OfflineError());
    const book = localBooks(opts.lang).find((b) => b.id === id);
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

type ReviewText = Omit<Review, 'id' | 'score' | 'max_score' | 'next_task_id'>;

/** Template reviews until the AI grades answers: the same feedback in both languages. */
const TEMPLATES: Record<Language, { right: (title: string) => ReviewText; miss: (title: string, answer: string) => ReviewText }> = {
  ru: {
    right: (title) => ({
      title: 'Мысль на месте!',
      for_what: `За разбор «${title}»`,
      strength: ['Ответ найден прямо в тексте.', 'Ты не поддалась на лишние варианты.'],
      gap: ['Попробуй объяснить ответ одной фразой:', 'так вывод станет крепче.'],
      advice_title: 'Попробуй формулу',
      advice: ['Причина → деталь из текста → вывод.'],
    }),
    miss: (title, answer) => ({
      title: 'Почти получилось',
      for_what: `За разбор «${title}»`,
      strength: ['Ты дочитала текст до конца', 'и выбрала ответ сама.'],
      gap: [`Верный ответ: «${answer}».`, 'Подсказка всегда есть в тексте.'],
      advice_title: 'Вернись к тексту',
      advice: ['Найди предложение, где есть ответ,', 'и сравни его с каждым вариантом.'],
    }),
  },
  kk: {
    right: (title) => ({
      title: 'Ой дәл түсті!',
      for_what: `«${title}» талдауы үшін`,
      strength: ['Жауап мәтіннің өзінен табылды.', 'Артық нұсқаларға алданбадың.'],
      gap: ['Жауапты бір сөйлеммен түсіндіріп көр:', 'сонда қорытынды бекемірек болады.'],
      advice_title: 'Формуланы қолданып көр',
      advice: ['Себеп → мәтіндегі дерек → қорытынды.'],
    }),
    miss: (title, answer) => ({
      title: 'Сәл қалды',
      for_what: `«${title}» талдауы үшін`,
      strength: ['Мәтінді соңына дейін оқыдың', 'және жауапты өзің таңдадың.'],
      gap: [`Дұрыс жауап: «${answer}».`, 'Кеңес әрқашан мәтінде бар.'],
      advice_title: 'Мәтінге орал',
      advice: ['Жауабы бар сөйлемді тауып,', 'оны әр нұсқамен салыстыр.'],
    }),
  },
};

/** Figma review for the garden; for the other items it is built from the answer. */
export function reviewFor(item: TaskItem, correct: boolean, lang: Language): Review {
  const fixed = mock.reviews.find((r) => r.id === item.review_id);
  if (fixed && correct) return lang === 'kk' && kkReviews[fixed.id] ? { ...fixed, ...kkReviews[fixed.id] } : fixed;
  const right = item.options.find((o) => o.id === item.correct_option_id);
  const t = TEMPLATES[lang];
  return correct
    ? { id: `review-${item.id}`, score: 10, max_score: 10, next_task_id: null, ...t.right(item.text_title) }
    : { id: `review-${item.id}-miss`, score: 3, max_score: 10, next_task_id: null, ...t.miss(item.text_title, right?.text ?? '') };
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
