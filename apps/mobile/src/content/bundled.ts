import { z } from 'zod';
import {
  FixedPackDefinition,
  Route,
  Skill,
  Task,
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
import mcqRu from '../../../../content/tasks/reading.mcq_text.ru.json';
import mcqKk from '../../../../content/tasks/reading.mcq_text.kk.json';
import findErrorRu from '../../../../content/tasks/reading.find_error.ru.json';
import findErrorKk from '../../../../content/tasks/reading.find_error.kk.json';
import whoSaidRu from '../../../../content/tasks/reading.who_said_what.ru.json';
import whoSaidKk from '../../../../content/tasks/reading.who_said_what.kk.json';
import zhumbakRu from '../../../../content/tasks/reading.zhumbak.ru.json';
import zhumbakKk from '../../../../content/tasks/reading.zhumbak.kk.json';
import formatsRu from '../../../../content/tasks/reading.zhumbaktar.ru.json';
import mathRu from '../../../../content/tasks/math.ru.json';
import routeReadRu from '../../../../content/routes/read.ru.json';
import routeMathRu from '../../../../content/routes/math.ru.json';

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
    ...mcqKk,
    ...findErrorKk,
    ...whoSaidKk,
    ...zhumbakKk,
  ]);
const TASK_BY_ID = new Map(BUNDLED_TASKS.map((t) => [t.id, t]));
export const taskById = (id: string) => TASK_BY_ID.get(id);
/** Open tasks count once in any pack; closed ones once per pack. */
export const isOpenTaskId = (id: string) => {
  const task = TASK_BY_ID.get(id);
  return !!task && !isClosedTask(task);
};

/**
 * Routes by subject. Only Russian ones exist yet: a Kazakh student walks the
 * Russian route until the translation lands (stated in the docs).
 */
const ROUTES: Record<ModuleName, Partial<Record<Lang, Route>>> = {
  reading: { ru: Route.parse(routeReadRu) },
  math: { ru: Route.parse(routeMathRu) },
};
export const routeFor = (module: ModuleName, lang: Lang): Route => ROUTES[module][lang] ?? ROUTES[module].ru!;

/** The second library: riddles, error hunts and investigations, one pack per language that has them. */
const ZHUMBAKTAR_V2: Partial<Record<Lang, FixedPackDefinition>> = { ru: FixedPackDefinition.parse(zhumbaktarRuV2) };

export function diagnosticPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(DIAGNOSTICS[lang], BUNDLED_TASKS, studentId);
}

/** Every zhumbak of the library. Not the lesson pack: it is answered through, never saved as the current one. */
export function zhumbakPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(ZHUMBAKTAR[lang], BUNDLED_TASKS, studentId);
}

/** Riddles, error hunts and investigations; Russian until the translation lands. */
export function zhumbaktarPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(ZHUMBAKTAR_V2[lang] ?? ZHUMBAKTAR_V2.ru!, BUNDLED_TASKS, studentId);
}

/** The fixed pack of one route step. */
export function stepPack(studentId: string, route: Route, state: Pick<StepState, 'packId' | 'step'>): Pack {
  return resolveFixedPack({ id: state.packId, lang: route.lang, kind: 'step', taskIds: state.step.taskIds }, BUNDLED_TASKS, studentId);
}
