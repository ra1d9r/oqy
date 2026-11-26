import { z } from 'zod';
import { Id, Lang, isClosedTask, type Pack, type Task } from './contracts';

/**
 * A pack defined in content (same for every student), e.g. the starting
 * diagnostic. The device ships it, so a new student can take it without
 * network; the server knows the same definition and accepts its answers.
 */
export const FixedPackDefinition = z.strictObject({
  id: Id,
  lang: Lang,
  /**
   * closed (default): a set to work through, e.g. the diagnostic; only closed
   * tasks, so it is checked offline. library: open tasks to pick from in any
   * order; it is never the current pack of a lesson. step: one step of a
   * route, any tasks; also never the current pack.
   */
  kind: z.enum(['closed', 'library', 'step']).optional(),
  taskIds: z.array(Id).min(1),
});
export type FixedPackDefinition = z.infer<typeof FixedPackDefinition>;

/** Fixed packs exist from the start, so they carry a constant creation date. */
export const FIXED_PACK_CREATED_AT = '2026-01-01T00:00:00.000Z';

export const isLibrary = (def: FixedPackDefinition) => def.kind === 'library';
/** Packs answered beside the lesson: the library and route steps. They never become the current pack. */
export const isSideline = (def: FixedPackDefinition) => def.kind === 'library' || def.kind === 'step';

/** Turns a definition into a Pack for one student. A library holds only open tasks, any other pack only closed ones. */
export function resolveFixedPack(def: FixedPackDefinition, pool: readonly Task[], studentId: string): Pack {
  const byId = new Map(pool.map((t) => [t.id, t]));
  const tasks = def.taskIds.map((id) => {
    const task = byId.get(id);
    if (!task) throw new Error(`Fixed pack ${def.id} refers to unknown task ${id}`);
    if (task.lang !== def.lang) throw new Error(`Fixed pack ${def.id}: task ${id} is in another language`);
    if (def.kind !== 'step' && isClosedTask(task) === isLibrary(def)) throw new Error(`Fixed pack ${def.id}: task ${id} must be ${isLibrary(def) ? 'open' : 'closed'}`);
    return task;
  });
  return { id: def.id, studentId, createdAt: FIXED_PACK_CREATED_AT, profileVersion: 0, tasks };
}
