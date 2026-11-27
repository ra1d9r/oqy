import {
  CourseSubmitResponse,
  DEFAULT_TZ_OFFSET_MINUTES,
  buildCourse,
  courseEntries,
  newId as defaultNewId,
  type Course,
  type CourseRequest,
  type CourseSubmission,
} from '@orleu/core';
import { libraryPackId, processSync, studentPlanInput, type SyncDeps } from './sync';

/**
 * The offline course of the day (stage 5). Built from the student's stored
 * answers by the plan's candidate rules; one open course per student, day and
 * language, so downloading twice gives the same course. With `ahead` it is a
 * later day's course, downloaded while there is network (scenario 23).
 */
export async function issueCourse(request: CourseRequest, deps: SyncDeps): Promise<Course | null> {
  const now = (deps.now ?? (() => new Date()))();
  const lang = request.lang ?? 'ru';
  const planned = await studentPlanInput(deps, request.studentId, lang, now, request.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET_MINUTES);
  // A later day's course (scenario 23) is planned as of that day: its reviews come due by then.
  const day = planned.today + (request.ahead ?? 0);
  const input = { ...planned.input, today: day };
  const open = await deps.storage.findOpenCourse(request.studentId, day, lang);
  if (open) return open.course;
  const course = buildCourse(input, {
    id: (deps.newId ?? defaultNewId)(),
    studentId: request.studentId,
    createdAt: now,
    libraryPackId: libraryPackId(deps, lang),
    ...(request.blocks ? { blocks: request.blocks } : {}),
    ...(request.exclude?.length ? { exclude: new Set(request.exclude) } : {}),
  });
  if (course) await deps.storage.saveCourse({ course });
  return course;
}

/**
 * The file of answers, handed in once per course id. Answers that fit the
 * course go through the normal sync (server check, AI grading, rates, plan,
 * analysed once). A second file for the same course counts only the answers
 * the first one had: a resend after a lost reply changes nothing.
 */
export async function submitCourse(submission: CourseSubmission, deps: SyncDeps): Promise<CourseSubmitResponse | null> {
  const stored = await deps.storage.getCourse(submission.courseId);
  if (!stored || stored.course.studentId !== submission.studentId) return null;
  const { valid, rejected } = courseEntries(stored.course, submission.entries);
  const first = !stored.submittedAt;
  const counted = first ? valid : valid.filter((e) => stored.entryIds?.includes(e.id));
  const sync = await processSync(
    {
      studentId: submission.studentId,
      profileVersion: submission.profileVersion,
      log: counted,
      lang: submission.lang ?? stored.course.lang,
      ...(submission.tzOffsetMinutes !== undefined ? { tzOffsetMinutes: submission.tzOffsetMinutes } : {}),
    },
    deps,
  );
  if (first) {
    const now = (deps.now ?? (() => new Date()))();
    await deps.storage.saveCourse({ ...stored, submittedAt: now.toISOString(), entryIds: valid.map((e) => e.id) });
  }
  return CourseSubmitResponse.parse({ status: first ? 'accepted' : 'already', rejected: rejected + (valid.length - counted.length), sync });
}
