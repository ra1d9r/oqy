/**
 * Row types of the future Supabase tables (Postgres, snake_case columns).
 * The mocks in mock.ts use exactly these shapes, so swapping the mock API for
 * supabase-js queries changes api.ts only.
 *
 *   profiles            1 row per auth.users row
 *   skills              catalogue of the 4 reading skills
 *   skill_progress      user × skill, with weekly history
 *   tasks               practice catalogue (reading, find_error, compare, zhumbak)
 *   task_items          one question of a task, with options and the key
 *   attempts            what the student answered
 *   reviews             Листик's feedback on an attempt
 *   chat_messages       «Мой разбор» dialogue
 *   zhumbak_cases       detective cases; clues and suspects as jsonb
 *   books               the shelf; chapters as jsonb
 *   downloads           what is saved on this device
 *   reading_progress    user × book
 *   roadmap_steps       «Путь читателя»
 *   achievements        catalogue; user_achievements marks earned ones
 */

export type Uuid = string;
export type Timestamp = string; // ISO 8601, timestamptz

export type Language = 'ru' | 'kk';

export type Profile = {
  id: Uuid;
  display_name: string;
  motto: string;
  email: string | null;
  language: Language;
  /** 1 = Figma sizes. Reader and long texts multiply by it. */
  font_scale: number;
  notifications_enabled: boolean;
  streak_days: number;
  texts_read: number;
  comprehension_percent: number;
  /** Month the student started, shown as «с ноября». */
  joined_at: Timestamp;
  is_guest: boolean;
};

export type SkillId = 'main_idea' | 'details' | 'inference' | 'sources';

export type Skill = {
  id: SkillId;
  title: string;
  /** Bar colour key in the theme. */
  color: 'accentMint' | 'accentSun' | 'accentSky' | 'brandPrimary';
  description: string;
};

export type SkillProgress = {
  user_id: Uuid;
  skill_id: SkillId;
  percent: number;
  /** Last weeks, oldest first. */
  weekly: number[];
};

export type TaskKind = 'reading' | 'find_error' | 'compare' | 'zhumbak';

export type Task = {
  id: Uuid;
  kind: TaskKind;
  title: string;
  subtitle: string;
  meta: string;
  minutes: number;
  /** Shown in «Листик рекомендует». */
  recommended: boolean;
  skill_id: SkillId;
};

export type AnswerOption = { id: string; label: string; text: string };

export type Source = { id: string; label: string; title: string; body: string };

export type TaskItem = {
  id: Uuid;
  task_id: Uuid;
  position: number;
  total: number;
  kicker: string;
  progress_label: string;
  text_title: string;
  /** Paragraphs. For find_error each one is a selectable statement. */
  text_body: string[];
  /** compare only. */
  sources: Source[] | null;
  question: string;
  hint: string;
  options: AnswerOption[];
  correct_option_id: string;
  review_id: Uuid;
};

export type Attempt = {
  id: Uuid;
  user_id: Uuid;
  task_item_id: Uuid;
  option_id: string;
  is_correct: boolean;
  created_at: Timestamp;
  /** Saved offline, not yet sent. */
  pending_sync: boolean;
};

export type Review = {
  id: Uuid;
  title: string;
  score: number;
  max_score: number;
  for_what: string;
  strength: string[];
  gap: string[];
  advice_title: string;
  advice: string[];
  next_task_id: Uuid | null;
};

export type ChatRole = 'listik' | 'user';

export type ChatMessage = { id: Uuid; role: ChatRole; text: string; created_at: Timestamp };

export type Clue = { id: string; n: number; title: string; text: string; locked: boolean };

export type Suspect = { id: string; name: string; sex: string; citizenship: string; testimony: string };

export type ZhumbakCase = {
  id: Uuid;
  number: string;
  title: string;
  question: string;
  minutes: number;
  clues: Clue[];
  suspects: Suspect[];
  culprit_id: string;
  verdict_right: string;
  verdict_wrong: string;
};

export type Chapter = { id: string; title: string; paragraphs: string[] };

export type BookCover = 'reading' | 'detective';

export type Book = {
  id: Uuid;
  title: string;
  kicker: string;
  meta: string;
  tone: 'peach' | 'mint' | 'sky' | 'sun';
  cover: BookCover;
  size_mb: number;
  chapters: Chapter[];
};

export type Download = { user_id: Uuid; book_id: Uuid; size_mb: number; downloaded_at: Timestamp };

export type ReadingProgress = {
  user_id: Uuid;
  book_id: Uuid;
  chapter_id: string;
  percent: number;
  minutes_left: number;
  bookmark_paragraph: number | null;
};

export type RoadmapStatus = 'done' | 'current' | 'locked';

export type RoadmapStep = {
  id: Uuid;
  position: number;
  title: string;
  status: RoadmapStatus;
  book_id: Uuid;
  chapter_id: string;
};

export type Achievement = {
  id: Uuid;
  title: string;
  description: string;
  tone: 'peach' | 'mint' | 'sky' | 'sun';
  /** null = not earned yet. */
  earned_at: Timestamp | null;
  progress: number;
  goal: number;
};
