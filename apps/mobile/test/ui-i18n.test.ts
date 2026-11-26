import { describe, expect, it } from 'vitest';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';
import { pluralForm, translate } from '../src/i18n';
import * as mock from '../src/data/mock';
import * as kkMock from '../src/data/mock.kk';
import { localCase, localSkills, localTasks } from '../src/data/l10n';

const uiKeys = Object.keys(ru).filter((k) => k.startsWith('ui.'));

describe('new interface strings', () => {
  it('every plural key has its three forms', () => {
    for (const key of uiKeys.filter((k) => k.endsWith('.one'))) {
      const base = key.slice(0, -'.one'.length);
      expect(ru, base).toHaveProperty(`${base}.few`);
      expect(ru, base).toHaveProperty(`${base}.many`);
    }
  });

  it('picks the Russian plural form', () => {
    expect([1, 21, 101].map(pluralForm)).toEqual(['one', 'one', 'one']);
    expect([2, 3, 4, 22, 34].map(pluralForm)).toEqual(['few', 'few', 'few', 'few', 'few']);
    expect([0, 5, 11, 12, 14, 25, 111].map(pluralForm)).toEqual(['many', 'many', 'many', 'many', 'many', 'many', 'many']);
  });

  it('really translates: kk differs from ru except names, units and numbers', () => {
    const same = uiKeys.filter((k) => kk[k as keyof typeof kk] === ru[k as keyof typeof ru]);
    expect(same.sort()).toEqual(['ui.auth.email', 'ui.chat.name', 'ui.common.mb', 'ui.nav.profile', 'ui.settings.account']);
  });

  it('fills the month list in both languages', () => {
    expect(translate('ru', 'ui.profile.months').split(',')).toHaveLength(12);
    expect(translate('kk', 'ui.profile.months').split(',')).toHaveLength(12);
  });
});

describe('Kazakh mock catalog', () => {
  it('covers every task, skill, achievement, book and chat row', () => {
    expect(Object.keys(kkMock.kkTasks).sort()).toEqual(mock.tasks.map((r) => r.id).sort());
    expect(Object.keys(kkMock.kkSkills).sort()).toEqual(mock.skills.map((r) => r.id).sort());
    expect(Object.keys(kkMock.kkAchievements).sort()).toEqual(mock.achievements.map((r) => r.id).sort());
    expect(Object.keys(kkMock.kkBooks).sort()).toEqual(mock.books.map((r) => r.id).sort());
    expect(Object.keys(kkMock.kkChatIntro).sort()).toEqual(mock.chatIntro.map((r) => r.id).sort());
    expect(Object.keys(kkMock.kkQuickReplies).sort()).toEqual(mock.chatQuickReplies.map((r) => r.id).sort());
  });

  it('covers every clue and suspect of the case, and keeps the key', () => {
    const kase = localCase('kk');
    expect(kase.culprit_id).toBe(mock.zhumbakCase.culprit_id);
    expect(kase.clues.map((c) => c.text)).not.toContain(mock.zhumbakCase.clues[0]!.text);
    for (const s of kase.suspects) expect(kkMock.kkCase.suspects).toHaveProperty(s.id);
  });

  it('keeps ids and order, only text changes', () => {
    expect(localTasks('kk').map((t) => t.id)).toEqual(mock.tasks.map((t) => t.id));
    expect(localSkills('kk').map((s) => s.color)).toEqual(mock.skills.map((s) => s.color));
    expect(localTasks('ru')).toBe(mock.tasks);
  });
});
