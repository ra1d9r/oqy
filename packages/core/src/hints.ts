import type { Lang, Task } from './contracts';

/**
 * Hints for maths and «find the error» (methods M7). Very limited on purpose:
 * a hint is a step of strategy, never the answer, and how many the student
 * may open depends on how well they know the topic.
 *
 * - A task may carry its own `hints`; otherwise the topic gives two general
 *   strategy hints (below), the same for every task of that topic.
 * - Budget by the topic rate and BKT: mastered (BKT ≥ 0,95) or rate ≥ 60 —
 *   none; rate 40–60 or unknown — one; below 40 — two.
 * - An opened hint is written into the answer (`hintsUsed`): a right answer
 *   with a hint is a Hard review, not a Good one, and BKT sees it.
 */
export const HINT_FORMATS = ['numeric', 'math_find_error', 'find_error'] as const;

const STRATEGY: Record<Lang, Record<string, readonly [string, string]>> = {
  ru: {
    'math.percent': ['Найди, от какого числа берётся процент: это целое, 100 %.', 'Переведи процент в дробь (15 % = 0,15) и умножь на целое.'],
    'math.equations': ['Перенеси числа без x в одну сторону, поменяв знак.', 'Раздели обе части на число при x и проверь ответ подстановкой.'],
    'math.functions': ['Найди, что не меняется (начальное значение), и что добавляется за каждую единицу x.', 'Подставь x из условия в формулу и посчитай по порядку действий.'],
    'math.data': ['Выпиши все числа из условия и посчитай, сколько их.', 'Среднее — сумма, делённая на количество; доля — часть, делённая на всё.'],
    'read.comprehension': ['Сверь каждое предложение с главной мыслью текста.', 'Ищи предложение, где причина и следствие перепутаны или противоречат тексту.'],
    'read.locate': ['Сверь числа, даты и имена в каждом предложении с текстом.', 'Ошибка — там, где сведение не совпадает с текстом слово в слово.'],
    'read.critical': ['Отличи факт, который можно проверить, от мнения автора.', 'Ищи вывод, который из текста не следует.'],
  },
  kk: {
    'math.percent': ['Пайыз қай саннан алынатынын тап: бұл бүтін, 100 %.', 'Пайызды бөлшекке айналдыр (15 % = 0,15) да, бүтінге көбейт.'],
    'math.equations': ['x жоқ сандарды таңбасын өзгертіп бір жаққа шығар.', 'Екі жағын x-тің алдындағы санға бөліп, жауапты қойып тексер.'],
    'math.functions': ['Не өзгермейтінін (бастапқы мәнді) және x-тің әр бірлігіне не қосылатынын тап.', 'Шарттағы x-ті формулаға қойып, амалдар ретімен есепте.'],
    'math.data': ['Шарттағы барлық санды жазып, олардың санын есепте.', 'Орташа — қосындының санға бөлінгені; үлес — бөліктің бүтінге бөлінгені.'],
    'read.comprehension': ['Әр сөйлемді мәтіннің негізгі ойымен салыстыр.', 'Себеп пен салдар шатасқан немесе мәтінге қайшы сөйлемді ізде.'],
    'read.locate': ['Әр сөйлемдегі сандарды, күндерді, есімдерді мәтінмен салыстыр.', 'Қате — мәлімет мәтінмен сөзбе-сөз сәйкес келмейтін жерде.'],
    'read.critical': ['Тексеруге болатын деректі автордың пікірінен ажырат.', 'Мәтіннен шықпайтын қорытындыны ізде.'],
  },
};

/** The hints of a task: its own, else the two strategy hints of its first topic; none for other formats. */
export function hintsOf(task: Task): readonly string[] {
  if (!(HINT_FORMATS as readonly string[]).includes(task.format)) return [];
  if ('hints' in task && task.hints && task.hints.length) return task.hints;
  return STRATEGY[task.lang]?.[task.skillIds[0] ?? ''] ?? [];
}

/** How many hints the student may open on this topic (see above). */
export function hintBudget(ratePct: number | null, pKnown?: number): number {
  if (pKnown !== undefined && pKnown >= 0.95) return 0;
  if (ratePct === null) return 1;
  if (ratePct >= 60) return 0;
  return ratePct >= 40 ? 1 : 2;
}
