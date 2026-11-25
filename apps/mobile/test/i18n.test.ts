import { describe, expect, it } from 'vitest';
import { TaskFormat } from '@orleu/core';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';
import { skillTitle, translate } from '../src/i18n';
import { SKILLS } from '../src/content/bundled';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('kk has exactly the keys of ru', () => {
    expect(Object.keys(kk).sort()).toEqual(Object.keys(ru).sort());
  });

  it('every filled kk string uses the same placeholders as ru', () => {
    for (const [key, value] of Object.entries(kk)) {
      if (value) expect(placeholders(value), key).toEqual(placeholders(ru[key as keyof typeof ru]));
    }
  });

  it('every ru string is filled', () => {
    for (const [key, value] of Object.entries(ru)) expect(value.length, key).toBeGreaterThan(0);
  });

  it('every kk string is filled', () => {
    for (const [key, value] of Object.entries(kk)) expect(value.length, key).toBeGreaterThan(0);
  });

  it('fills placeholders', () => {
    expect(translate('ru', 'task.counter', { n: 2, total: 8 })).toBe('Задание 2 из 8');
    expect(translate('kk', 'today.greeting', { name: 'Ерлан' })).toBe('Сәлем, Ерлан!');
  });

  it('has labels for every format and every bundled skill', () => {
    for (const f of TaskFormat.options) expect(ru).toHaveProperty(`format.${f}`);
    for (const s of SKILLS) expect(skillTitle('kk', s.id, 'x')).not.toBe('x');
  });
});
