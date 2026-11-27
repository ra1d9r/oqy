import { describe, expect, it } from 'vitest';
import { firstSentence, sourceOf, splitEvidence, stripNumbering } from '../src/ui/taskText';
import { BUNDLED_TASKS } from '../src/content/bundled';

describe('statements are numbered once', () => {
  it('cuts a leading «1.», «2)» or «(3)»', () => {
    expect(stripNumbering('1. В объявлении сказано, что победит самая дружная семья.')).toBe('В объявлении сказано, что победит самая дружная семья.');
    expect(stripNumbering('2) Магазин закрыт')).toBe('Магазин закрыт');
    expect(stripNumbering('(3) Автобус в 8:30')).toBe('Автобус в 8:30');
    expect(stripNumbering('  4.Тазалау сенбі күні')).toBe('Тазалау сенбі күні');
  });

  it('keeps numbers that are part of the text', () => {
    expect(stripNumbering('1,5 кг муки')).toBe('1,5 кг муки');
    expect(stripNumbering('1.5 кг муки')).toBe('1.5 кг муки');
    expect(stripNumbering('15 учеников пришли')).toBe('15 учеников пришли');
    expect(stripNumbering('Команда заняла первое место.')).toBe('Команда заняла первое место.');
  });

  it('leaves no bundled riddle fact or option with its own number', () => {
    for (const task of BUNDLED_TASKS) {
      const lines = [...(task.format === 'riddle' ? task.facts : []), ...('options' in task ? task.options.map((o) => o.text) : [])];
      for (const line of lines) expect(stripNumbering(line), task.id).not.toMatch(/^\(?\d{1,2}[.)](?!\d)/);
    }
  });
});

describe('the label of a source text', () => {
  it('takes the kind the text names at its start', () => {
    expect(sourceOf('Объявление. Кружок робототехники: вторник.')).toEqual({ label: 'Объявление', text: 'Кружок робототехники: вторник.' });
    expect(sourceOf('Объявление: «Ветеринар принимает в амбулатории».').label).toBe('Объявление');
    expect(sourceOf('Памятка на ферме «Акжол». Утренняя дойка в 6:00.')).toEqual({ label: 'Памятка на ферме «Акжол»', text: 'Утренняя дойка в 6:00.' });
    expect(sourceOf('Хабарландыру. Робототехника үйірмесі.').label).toBe('Хабарландыру');
    expect(sourceOf('Анықтама. Балқаш — көл.').label).toBe('Анықтама');
  });

  it('gives no label to a text that starts with its story', () => {
    expect(sourceOf('Бабушка научила Айсулу печь баурсаки. Сначала…').label).toBeNull();
    expect(sourceOf('В ауле Акжар пастбище за рекой. Через реку…').label).toBeNull();
    expect(sourceOf('Совет старшеклассников опросил 60 учеников.').label).toBeNull();
    expect(sourceOf('Короткий текст без точки').label).toBeNull();
  });
});

describe('the worked example', () => {
  it('splits the text around the evidence', () => {
    expect(splitEvidence('Утром шёл дождь. Зонта не было.', 'Зонта не было')).toEqual(['Утром шёл дождь. ', 'Зонта не было', '.']);
    expect(splitEvidence('Текст', 'нет такого')).toBeNull();
    expect(splitEvidence('Текст', undefined)).toBeNull();
  });

  it('keeps one sentence of the explanation', () => {
    expect(firstSentence('В тексте сказано: «Перчатки выдадим». Значит, приносить не нужно.')).toBe('В тексте сказано: «Перчатки выдадим».');
    expect(firstSentence('Без точки в конце')).toBe('Без точки в конце');
  });
});
