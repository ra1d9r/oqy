import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { FixedPackDefinition, Route, Skill, Task, resolveFixedPack, routeStepPacks } from '@orleu/core';

export const DEFAULT_CONTENT_DIR = fileURLToPath(new URL('../../content', import.meta.url));

export interface Content {
  skills: Skill[];
  tasks: Task[];
  /** Packs defined in content/packs/*.json (e.g. the diagnostic) and one per route step. */
  fixedPacks: FixedPackDefinition[];
  routes: Route[];
}

/**
 * Loads content/skills.json and every content/tasks/*.json file (each an
 * array of tasks). Everything is validated by the shared schemas; task ids
 * must be unique and every skill a task refers to must exist. Fixed packs
 * from content/packs/*.json must refer to existing tasks of the right kind.
 */
export function loadContent(dir: string = DEFAULT_CONTENT_DIR): Content {
  const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

  const skills = z.array(Skill).parse(readJson(join(dir, 'skills.json')));
  const tasksDir = join(dir, 'tasks');
  const tasks = readdirSync(tasksDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((file) => {
      const parsed = z.array(Task).safeParse(readJson(join(tasksDir, file)));
      if (!parsed.success) throw new Error(`Invalid tasks in ${file}: ${z.prettifyError(parsed.error)}`);
      return parsed.data;
    });

  const ids = new Set<string>();
  const skillIds = new Set(skills.map((s) => s.id));
  for (const task of tasks) {
    if (ids.has(task.id)) throw new Error(`Duplicate task id ${task.id}`);
    ids.add(task.id);
    for (const skillId of task.skillIds) {
      if (!skillIds.has(skillId)) throw new Error(`Task ${task.id} refers to unknown skill ${skillId}`);
    }
  }
  const packsDir = join(dir, 'packs');
  const fixedPacks = existsSync(packsDir)
    ? readdirSync(packsDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((file) => FixedPackDefinition.parse(readJson(join(packsDir, file))))
    : [];
  const routesDir = join(dir, 'routes');
  const routes = existsSync(routesDir)
    ? readdirSync(routesDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((file) => Route.parse(readJson(join(routesDir, file))))
    : [];
  fixedPacks.push(...routes.flatMap(routeStepPacks));
  const packIds = new Set<string>();
  for (const def of fixedPacks) {
    if (packIds.has(def.id)) throw new Error(`Duplicate fixed pack id ${def.id}`);
    packIds.add(def.id);
    resolveFixedPack(def, tasks, 'validation');
  }

  return { skills, tasks, fixedPacks, routes };
}
