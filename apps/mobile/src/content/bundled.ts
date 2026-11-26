import { z } from 'zod';
import { FixedPackDefinition, Skill, Task, resolveFixedPack, type Lang, type Pack } from '@orleu/core';
import skillsJson from '../../../../content/skills.json';
import diagnosticRu from '../../../../content/packs/diagnostic.ru.json';
import diagnosticKk from '../../../../content/packs/diagnostic.kk.json';
import zhumbaktarRu from '../../../../content/packs/zhumbaktar.ru.json';
import zhumbaktarKk from '../../../../content/packs/zhumbaktar.kk.json';
import mcqRu from '../../../../content/tasks/reading.mcq_text.ru.json';
import mcqKk from '../../../../content/tasks/reading.mcq_text.kk.json';
import findErrorRu from '../../../../content/tasks/reading.find_error.ru.json';
import findErrorKk from '../../../../content/tasks/reading.find_error.kk.json';
import whoSaidRu from '../../../../content/tasks/reading.who_said_what.ru.json';
import whoSaidKk from '../../../../content/tasks/reading.who_said_what.kk.json';
import zhumbakRu from '../../../../content/tasks/reading.zhumbak.ru.json';
import zhumbakKk from '../../../../content/tasks/reading.zhumbak.kk.json';

/**
 * Content shipped inside the app so that a new student can register and
 * take the diagnostic and open the zhumbak library with no network.
 * Everything else comes in packs from the server. Validated with the shared schemas when the app starts.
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
  .parse([...mcqRu, ...findErrorRu, ...whoSaidRu, ...zhumbakRu, ...mcqKk, ...findErrorKk, ...whoSaidKk, ...zhumbakKk]);

export function diagnosticPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(DIAGNOSTICS[lang], BUNDLED_TASKS, studentId);
}

/** Every zhumbak of the library. Not the lesson pack: it is answered through, never saved as the current one. */
export function zhumbakPack(studentId: string, lang: Lang): Pack {
  return resolveFixedPack(ZHUMBAKTAR[lang], BUNDLED_TASKS, studentId);
}
