import { z } from 'zod';
import { FixedPackDefinition, Skill, Task, resolveFixedPack, type Pack } from '@orleu/core';
import skillsJson from '../../../../content/skills.json';
import diagnosticJson from '../../../../content/packs/diagnostic.ru.json';
import mcqJson from '../../../../content/tasks/reading.mcq_text.ru.json';
import findErrorJson from '../../../../content/tasks/reading.find_error.ru.json';
import whoSaidJson from '../../../../content/tasks/reading.who_said_what.ru.json';

/**
 * Content shipped inside the app so that a new student can register and
 * take the diagnostic with no network. Everything else comes in packs from
 * the server. Validated with the shared schemas when the app starts.
 */
export const SKILLS: readonly Skill[] = z.array(Skill).parse(skillsJson);
export const DIAGNOSTIC: FixedPackDefinition = FixedPackDefinition.parse(diagnosticJson);
export const BUNDLED_TASKS: readonly Task[] = z.array(Task).parse([...mcqJson, ...findErrorJson, ...whoSaidJson]);

export function diagnosticPack(studentId: string): Pack {
  return resolveFixedPack(DIAGNOSTIC, BUNDLED_TASKS, studentId);
}
