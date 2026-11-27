import { describe, expect, it } from 'vitest';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';
import { pluralForm, translate } from '../src/i18n';

const v2Keys = Object.keys(ru).filter((k) => k.startsWith('v2.'));

describe('interface strings of the approved design', () => {
  it('has every key in Kazakh too', () => {
    expect(v2Keys.filter((k) => !(k in kk))).toEqual([]);
  });

  it('really translates: kk differs from ru except names that are the same in both', () => {
    const same = v2Keys.filter((k) => kk[k as keyof typeof kk] === ru[k as keyof typeof ru]);
    expect(same.sort()).toEqual(['v2.account.title', 'v2.avatar.pic.penguin', 'v2.avatar.title', 'v2.choice.theory', 'v2.day.score', 'v2.home.streak', 'v2.hunt.logic', 'v2.inv.brief', 'v2.settings.account', 'v2.streak.title', 'v2.subject.math', 'v2.tab.profile', 'v2.zh.score', 'v2.zh.title']);
  });

  it('fills placeholders in both languages', () => {
    expect(translate('ru', 'v2.home.hello', { name: 'Айжан' })).toBe('Привет, Айжан!');
    expect(translate('kk', 'v2.zh.caseNo', { n: 7 })).toBe('№ 7 іс');
  });

  it('picks the Russian plural form', () => {
    expect([1, 21, 101].map(pluralForm)).toEqual(['one', 'one', 'one']);
    expect([2, 3, 4, 22, 34].map(pluralForm)).toEqual(['few', 'few', 'few', 'few', 'few']);
    expect([0, 5, 11, 12, 14, 25, 111].map(pluralForm)).toEqual(['many', 'many', 'many', 'many', 'many', 'many', 'many']);
  });
});
