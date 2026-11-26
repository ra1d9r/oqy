import * as mock from './mock';
import * as kk from './mock.kk';
import type { Achievement, Book, ChatMessage, Language, RoadmapStep, Skill, Task, ZhumbakCase } from './schema';

/** Overlays translated fields on rows with the same id. Russian is the base language. */
function overlay<T extends { id: string }>(rows: T[], lang: Language, tr: Record<string, Partial<T>>): T[] {
  return lang === 'ru' ? rows : rows.map((r) => ({ ...r, ...tr[r.id] }));
}

export const localTasks = (lang: Language): Task[] => overlay(mock.tasks, lang, kk.kkTasks);
export const localSkills = (lang: Language): Skill[] => overlay(mock.skills, lang, kk.kkSkills);
export const localAchievements = (lang: Language): Achievement[] => overlay(mock.achievements, lang, kk.kkAchievements);
export const localBooks = (lang: Language): Book[] => overlay(mock.books, lang, kk.kkBooks);
export const localSteps = (lang: Language): RoadmapStep[] => overlay(mock.roadmapSteps, lang, kk.kkSteps);
export const localChatIntro = (lang: Language): ChatMessage[] => overlay(mock.chatIntro, lang, kk.kkChatIntro);
export const localQuickReplies = (lang: Language) => overlay(mock.chatQuickReplies, lang, kk.kkQuickReplies);
export const localChatFallback = (lang: Language) => (lang === 'kk' ? kk.kkChatFallback : mock.chatFallback);

export function localCase(lang: Language): ZhumbakCase {
  const base = mock.zhumbakCase;
  if (lang === 'ru') return base;
  return {
    ...base,
    question: kk.kkCase.question,
    verdict_right: kk.kkCase.verdict_right,
    verdict_wrong: kk.kkCase.verdict_wrong,
    clues: base.clues.map((c) => ({ ...c, ...kk.kkCase.clues[c.id] })),
    suspects: base.suspects.map((s) => ({ ...s, ...kk.kkCase.suspects[s.id] })),
  };
}
