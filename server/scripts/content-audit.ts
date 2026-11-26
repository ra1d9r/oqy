/**
 * Audits the task base (development time only): DeepSeek solves every closed
 * task (and every investigation's culprit) blind, and code checks the
 * quality rules. Prints the tasks to look at; changes nothing.
 *
 *   npm run content:audit -w @orleu/server -- --lang ru --module math
 *
 * Options: --lang ru|kk|all, --module reading|math|all, --only <id prefix>,
 * --concurrency (default 8).
 */
import { parseArgs } from 'node:util';
import { loadContent } from '../src/content';
import { isBlindCheckable, norm, qualityProblems } from '../src/content-tools';
import { blindCheck, mapLimit, realClient, writeReport } from './content-lib';

const { values } = parseArgs({
  options: {
    lang: { type: 'string', default: 'all' },
    module: { type: 'string', default: 'all' },
    only: { type: 'string' },
    concurrency: { type: 'string', default: '8' },
  },
});
const { tasks: all } = loadContent();
const tasks = all.filter(
  (t) =>
    (values.lang === 'all' || t.lang === values.lang) &&
    (values.module === 'all' || t.module === values.module) &&
    (!values.only || t.id.startsWith(values.only)),
);

const findings: { id: string; problems: string[] }[] = [];
for (const t of tasks) {
  const others = new Set(all.filter((x) => x.id !== t.id).map((x) => norm(x.body)));
  const problems = qualityProblems(t, others);
  if (problems.length) findings.push({ id: t.id, problems });
}

const client = realClient();
const checkable = tasks.filter(isBlindCheckable);
let done = 0;
await mapLimit(checkable, Number(values.concurrency), async (t) => {
  const v = await blindCheck(client, t);
  if (!v.ok) findings.push({ id: t.id, problems: [v.reason] });
  done++;
  if (done % 20 === 0 || done === checkable.length) console.log(`[${done}/${checkable.length}]`);
});

findings.sort((a, b) => (a.id < b.id ? -1 : 1));
for (const f of findings) console.log(`${f.id}: ${f.problems.join('; ')}`);
console.log(`\nПроверено ${tasks.length} (вслепую ${checkable.length}). Замечаний: ${findings.length}. ${writeReport('audit', findings)}`);
