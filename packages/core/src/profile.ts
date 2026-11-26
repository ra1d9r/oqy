import type { Answer, Profile, SkillState, Task } from './contracts';
import type { ScoreResult } from './check';
import { SM2, isDue, qualityOf, schedule } from './schedule';

/**
 * Skill model (first version, will be tuned).
 *
 * Elo/1PL-IRT style update, with mastery m and task difficulty d on the same
 * 0..1 scale:
 *
 *   expected  p  = 1 / (1 + exp(-SLOPE * (m - d)))     chance to succeed
 *   observed  s  = score / maxScore                     0..1
 *   step      k  = K_MIN + (K_MAX - K_MIN) * u          bigger while unsure
 *   mastery   m' = clamp(m + k * (s - p), 0, 1)
 *   unsure    u' = clamp(u * UNC_DECAY + UNC_SURPRISE * (s - p)^2, UNC_MIN, 1)
 *
 * So: a hard task solved moves mastery up a lot, an easy task failed moves it
 * down a lot, and an expected result barely moves it. Every observation makes
 * us more certain, a surprising one less so.
 *
 * The update applies to every skill the task trains. The SM-2 schedule moves
 * only when a skill is due (now >= nextReviewAt), so several answers on the
 * same skill in one session count as one review. The profile version is NOT
 * bumped here: the server bumps it once per sync.
 */
export const MODEL = {
  SLOPE: 6,
  K_MIN: 0.04,
  K_MAX: 0.25,
  UNC_DECAY: 0.85,
  UNC_SURPRISE: 0.1,
  UNC_MIN: 0.05,
  INITIAL_MASTERY: 0.5,
  INITIAL_UNCERTAINTY: 1,
} as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function expectedSuccess(mastery: number, difficulty: number): number {
  return 1 / (1 + Math.exp(-MODEL.SLOPE * (mastery - difficulty)));
}

/** State for a skill we have not observed yet: average level, fully unsure, due now. */
export function initialSkillState(skillId: string, now: Date): SkillState {
  return {
    skillId,
    mastery: MODEL.INITIAL_MASTERY,
    uncertainty: MODEL.INITIAL_UNCERTAINTY,
    nextReviewAt: now.toISOString(),
    ease: SM2.INITIAL_EASE,
    repetitions: 0,
    intervalDays: 0,
  };
}

export function createProfile(studentId: string, skillIds: readonly string[], now: Date): Profile {
  return {
    studentId,
    skills: [...new Set(skillIds)].map((id) => initialSkillState(id, now)),
    version: 0,
    updatedAt: now.toISOString(),
  };
}

export function getSkillState(profile: Profile, skillId: string, now: Date): SkillState {
  return profile.skills.find((s) => s.skillId === skillId) ?? initialSkillState(skillId, now);
}

/** `quality` is the SM-2 quality of this answer (qualityOf); it moves the schedule only when the skill is due. */
export function updateSkill(skill: SkillState, difficulty: number, result: ScoreResult, now: Date, quality: number): SkillState {
  const s = result.maxScore > 0 ? clamp(result.score / result.maxScore, 0, 1) : 0;
  const p = expectedSuccess(skill.mastery, difficulty);
  const k = MODEL.K_MIN + (MODEL.K_MAX - MODEL.K_MIN) * skill.uncertainty;
  const surprise = (s - p) ** 2;

  const updated: SkillState = {
    ...skill,
    mastery: clamp(skill.mastery + k * (s - p), 0, 1),
    uncertainty: clamp(skill.uncertainty * MODEL.UNC_DECAY + MODEL.UNC_SURPRISE * surprise, MODEL.UNC_MIN, 1),
  };
  return isDue(skill, now) ? schedule(updated, quality, now) : updated;
}

/** Pure: returns a new profile with every skill of the task updated by the result. `answer` tells a riddle solved with hints. */
export function applyAnswerToProfile(profile: Profile, task: Task, result: ScoreResult, now: Date, answer?: Answer | null): Profile {
  const touched = new Set(task.skillIds);
  const quality = qualityOf(task, answer, result);
  const skills = profile.skills.map((skill) =>
    touched.has(skill.skillId) ? updateSkill(skill, task.difficulty, result, now, quality) : skill,
  );
  for (const skillId of touched) {
    if (!profile.skills.some((s) => s.skillId === skillId)) {
      skills.push(updateSkill(initialSkillState(skillId, now), task.difficulty, result, now, quality));
    }
  }
  return { ...profile, skills, updatedAt: now.toISOString() };
}
