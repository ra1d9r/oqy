import { describe, expect, it } from 'vitest';
import { AccountSettings } from '../src/accounts';
import { COURSE_BLOCKS, CourseRequest, courseBlocksForMinutes } from '../src/course';
import { MAX_PLAN_SIZE } from '../src/contracts';
import { DAILY_MINUTES, goalForMinutes } from '../src/plan';

describe('minutes a day (12.10)', () => {
  it('turns minutes into items of the plan, about 5 minutes each, capped', () => {
    expect(DAILY_MINUTES.map(goalForMinutes)).toEqual([1, 2, 3, 6, 9, MAX_PLAN_SIZE]);
  });

  it('cuts the offline course to the minutes, from 2 blocks to the full course', () => {
    expect(DAILY_MINUTES.map((m) => courseBlocksForMinutes(m))).toEqual([2, 2, 3, 6, 6, 6]);
    expect(courseBlocksForMinutes(undefined)).toBe(COURSE_BLOCKS);
    expect(CourseRequest.safeParse({ studentId: 'stu-1', blocks: 3 }).success).toBe(true);
    expect(CourseRequest.safeParse({ studentId: 'stu-1', blocks: COURSE_BLOCKS + 1 }).success).toBe(false);
  });

  it('keeps settings saved before minutes valid and takes the new ones', () => {
    const base = { name: null, grade: 7, lang: 'ru' } as const;
    for (const dailyGoal of [2, 4, 6]) expect(AccountSettings.safeParse({ ...base, dailyGoal }).success).toBe(true);
    expect(AccountSettings.safeParse({ ...base, dailyMinutes: 30, dailyGoal: 6 }).success).toBe(true);
    expect(AccountSettings.safeParse({ ...base, dailyMinutes: 20 }).success).toBe(false);
    expect(AccountSettings.safeParse({ ...base, dailyGoal: MAX_PLAN_SIZE + 1 }).success).toBe(false);
  });
});
