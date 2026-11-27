import { z } from 'zod';
import {
  FixedPackDefinition,
  Route,
  Skill,
  Task,
  Textbook,
  isClosedTask,
  resolveFixedPack,
  type Lang,
  type ModuleName,
  type Pack,
  type StepState,
} from '@orleu/core';
import skillsJson from '../../../../content/skills.json';
import diagnosticRu from '../../../../content/packs/diagnostic.ru.json';
import diagnosticKk from '../../../../content/packs/diagnostic.kk.json';
import zhumbaktarRu from '../../../../content/packs/zhumbaktar.ru.json';
import zhumbaktarKk from '../../../../content/packs/zhumbaktar.kk.json';
import zhumbaktarRuV2 from '../../../../content/packs/zhumbaktar.ru.v2.json';
import zhumbaktarKkV2 from '../../../../content/packs/zhumbaktar.kk.v2.json';
import mcqRu from '../../../../content/tasks/reading.mcq_text.ru.json';
import mcqKk from '../../../../content/tasks/reading.mcq_text.kk.json';
import findErrorRu from '../../../../content/tasks/reading.find_error.ru.json';
import findErrorKk from '../../../../content/tasks/reading.find_error.kk.json';
import whoSaidRu from '../../../../content/tasks/reading.who_said_what.ru.json';
import whoSaidKk from '../../../../content/tasks/reading.who_said_what.kk.json';
import zhumbakRu from '../../../../content/tasks/reading.zhumbak.ru.json';
import zhumbakKk from '../../../../content/tasks/reading.zhumbak.kk.json';
import formatsRu from '../../../../content/tasks/reading.zhumbaktar.ru.json';
import formatsKk from '../../../../content/tasks/reading.zhumbaktar.kk.json';
import mathRu from '../../../../content/tasks/math.ru.json';
import mathKk from '../../../../content/tasks/math.kk.json';
import methodsFormatsRu from '../../../../content/tasks/methods.formats.ru.json';
import methodsFormatsKk from '../../../../content/tasks/methods.formats.kk.json';
import routeReadRu from '../../../../content/routes/read.ru.json';
import routeMathRu from '../../../../content/routes/math.ru.json';
import routeReadKk from '../../../../content/routes/read.kk.json';
import routeMathKk from '../../../../content/routes/math.kk.json';
import bookReadRu from '../../../../content/textbook/read.ru.json';
import bookMathRu from '../../../../content/textbook/math.ru.json';
import bookReadKk from '../../../../content/textbook/read.kk.json';
import bookMathKk from '../../../../content/textbook/math.kk.json';

/**
 * Content shipped inside the app: a new student registers, takes the level
 * check, walks the routes and opens the zhumbaktar with no network. Lesson
 * packs come from the server. Validated with the shared schemas at start.
 */
export const SKILLS: readonly Skill[] = z.array(Skill).parse(skillsJson);
export const DIAGNOSTICS: Record<Lang, FixedPackDefinition> = {
  ru: FixedPackDefinition.parse(diagnosticRu),
  kk: FixedPackDefinition.parse(diagnosticKk),
};
export const ZHUMBAKTAR: Record<Lang, FixedPackDefinition> = {
  ru: FixedPackDefinition.parse(zhumbaktarRu),
  kk: FixedPackDefinition.parse(zhumbaktarKk),
};
export const BUNDLED_TASKS: readonly Task[] = z
  .array(Task)
  .parse([
    ...mcqRu,
    ...findErrorRu,
    ...whoSaidRu,
    ...zhumbakRu,
    ...formatsRu,
    ...mathRu,
    ...methodsFormatsRu,
    ...mcqKk,
    ...findErrorKk,
    ...whoSaidKk,
    ...zhumbakKk,
    ...formatsKk,
    ...mathKk,
    ...methodsFormatsKk,
  ]);
const TASK_BY_ID = new Map(BUNDLED_TASKS.map((t) => [t.id, t]));
export const taskById = (id: string) => TASK_BY_ID.get(id);
/** Open tasks count once in any pack; closed ones once per pack. */
export const isOpenTaskId = (id: string) => {
  const task = TASK_BY_ID.get(id);
  return !!task && !isClosedTask(task);
};

/** Routes by subject and language; the Kazakh ones follow the Russian ones step by step. */
const ROUTES: Record<ModuleName, Partial<Record<Lang, Route>>> = {
  reading: { ru: Route.parse(routeReadRu), kk: Route.parse(routeReadKk) },
  math: { ru: Route.parse(routeMathRu), kk: Route.parse(routeMathKk) },
};
export const routeFor = (module: ModuleName, lang: Lang): Route => ROUTES[module][lang] ?? ROUTES[module].ru!;

/** The textbook (stage 10): theory for each route step, by subject and language. */
const BOOKS: Record<ModuleName, Record<Lang, Textbook>> = {
  reading: { ru: Textbook.parse(bookReadRu), kk: Textbook.parse(bookReadKk) },
  math: { ru: Textbook.parse(bookMathRu), kk: Textbook.parse(bookMathKk) },
};
export const textbookFor = (module: ModuleName, lang: Lang): Textbook => BOOKS[module][lang];
export const lessonFor = (module: ModuleName, lang: Lang, stepId: string) => BOOKS[module][lang].lessons.find((l) => l.stepId === stepId);

/** The second library: riddles, error hunts and investigations, one pack per language that has them. */
const ZHUMBAKTAR_V2: Partial<Record<Lang, FixedPackDefinition>> = {
  ru: FixedPackDefinition.parse(zhumbaktarRuV2),
  kk: FixedPackDefinition.parse(zhumbaktarKkV2),
};

export function diagnosticPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(DIAGNOSTICS[lang], BUNDLED_TASKS, studentId);
}

/** Every zhumbak of the library. Not the lesson pack: it is answered through, never saved as the current one. */
export function zhumbakPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(ZHUMBAKTAR[lang], BUNDLED_TASKS, studentId);
}

/** Riddles, error hunts and investigations in the student's language (Russian when a language has none). */
export function zhumbaktarPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(ZHUMBAKTAR_V2[lang] ?? ZHUMBAKTAR_V2.ru!, BUNDLED_TASKS, studentId);
}

/** The fixed pack of one route step. */
export function stepPack(studentId: string, route: Route, state: Pick<StepState, 'packId' | 'taskIds'>): Pack {
  return resolveFixedPack({ id: state.packId, lang: route.lang, kind: 'step', taskIds: state.taskIds }, BUNDLED_TASKS, studentId);
}
