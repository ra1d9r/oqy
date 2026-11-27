import type { ClassOverview } from '@orleu/core';
import type { MessageKey } from '../i18n';

type T = (k: MessageKey, p?: Record<string, string | number>) => string;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Everything that comes from a student (the name) or the teacher (the class name) goes through here. */
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);

const pct = (x: number | null) => (x === null ? '—' : `${x} %`);

/**
 * The class summary as a page to print or save as PDF (A4, black on white,
 * no scripts). The same summary the teacher sees on the screen: levels,
 * activity, topics to work on. No answers.
 */
export function classReportHtml(input: { overview: ClassOverview; t: T; topic: (skillId: string) => string; date: string; lang: 'ru' | 'kk' }): string {
  const { overview, t, topic, date, lang } = input;
  const { summary, students } = overview;
  const rows = students
    .map((s, i) => {
      const name = s.name ?? t('v2.teacher.noName', { n: i + 1 });
      const last = s.daysSince === null ? t('v2.teacher.noAnswers') : s.daysSince === 0 ? t('v2.teacher.today') : t('v2.teacher.daysAgo', { n: s.daysSince });
      return `<tr class="${s.attention}"><td>${escapeHtml(name)}</td><td>${pct(s.reading)}</td><td>${pct(s.math)}</td><td>${s.answers7} / ${s.activeDays7}</td><td>${escapeHtml(t(`v2.teacher.att.${s.attention}`))}<br><small>${escapeHtml(last)}</small></td><td>${escapeHtml(s.weak.map(topic).join(', '))}</td></tr>`;
    })
    .join('');
  const weak = summary.weakTopics.length
    ? `<ul>${summary.weakTopics.map((w) => `<li>${escapeHtml(t('v2.teacher.weakRow', { topic: topic(w.skillId), rate: w.avgRate, below: w.below, of: w.of }))}</li>`).join('')}</ul>`
    : `<p>${escapeHtml(t('v2.teacher.weakNone'))}</p>`;
  const assignments = overview.assignments.length
    ? `<h2>${escapeHtml(t('v2.teacher.tasksTitle'))}</h2><ul>${overview.assignments
        .map((a) => `<li>${escapeHtml(`${topic(a.skillId)}: ${t('v2.teacher.taskProgress', { count: a.count, done: a.completed, of: a.of })}`)}</li>`)
        .join('')}</ul>`
    : '';

  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${escapeHtml(overview.name)}</title><style>
@page{size:A4;margin:16mm}
*{box-sizing:border-box}
body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#111;margin:0}
h1{font-size:22px;margin:0 0 2px}h2{font-size:15px;margin:18px 0 6px}
p,ul{margin:4px 0}ul{padding-left:18px}
.meta{color:#555;margin:0 0 12px}
.kpi{display:flex;gap:10px;margin:10px 0}.kpi div{flex:1;border:1.5px solid #111;border-radius:8px;padding:8px 10px}.kpi b{display:block;font-size:20px}
table{width:100%;border-collapse:collapse;margin-top:6px}
th,td{border:1px solid #999;padding:5px 7px;text-align:left;vertical-align:top}
th{background:#eee}tr.low td{background:#fde9e3}tr.idle td{background:#f0f0f0}
small{color:#555}footer{margin-top:16px;color:#666;font-size:11px}
</style></head><body>
<h1>${escapeHtml(overview.name)}</h1>
<p class="meta">${escapeHtml(t('v2.teacher.summaryHead', { name: overview.name, date }))} · ${escapeHtml(t('v2.teacher.code', { code: overview.code }))}</p>
<div class="kpi"><div><b>${summary.students}</b>${escapeHtml(t('v2.teacher.kpiStudents'))}</div><div><b>${summary.active7}</b>${escapeHtml(t('v2.teacher.kpiActive'))}</div><div><b>${summary.needAttention}</b>${escapeHtml(t('v2.teacher.kpiAttention'))}</div><div><b>${pct(summary.avgReading)}</b>${escapeHtml(t('v2.subject.read'))}</div><div><b>${pct(summary.avgMath)}</b>${escapeHtml(t('v2.subject.math'))}</div></div>
<h2>${escapeHtml(t('v2.teacher.weakTitle'))}</h2>${weak}${assignments}
<h2>${escapeHtml(t('v2.teacher.studentsTitle'))}</h2>
<table><thead><tr><th>${escapeHtml(t('v2.teacher.colName'))}</th><th>${escapeHtml(t('v2.subject.read'))}</th><th>${escapeHtml(t('v2.subject.math'))}</th><th>${escapeHtml(t('v2.teacher.colWeek'))}</th><th>${escapeHtml(t('v2.teacher.colStatus'))}</th><th>${escapeHtml(t('v2.teacher.colWeak'))}</th></tr></thead><tbody>${rows}</tbody></table>
<footer>${escapeHtml(t('v2.teacher.printFoot'))}</footer>
</body></html>`;
}
