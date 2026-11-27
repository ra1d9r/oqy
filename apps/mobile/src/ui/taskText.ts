/**
 * Plain text helpers of the task screen. No React here: tested in Node.
 */

/**
 * A statement without its own leading number: the screen puts a letter or a
 * number badge next to it, so «1. В объявлении…» would be numbered twice.
 * Only a number with «.» or «)» is cut; «1,5 кг» and «1.5 кг» stay.
 */
export function stripNumbering(text: string): string {
  return text.replace(/^\s*\(?\d{1,2}[.)](?!\d)\s*/, '');
}

/** A label up to «.» or «:», quotes allowed only around a name: «Памятка на ферме «Акжол».». */
const LABEL = /^((?:[^.:!?«»"\d\n]|«[^»\n]{1,30}»){3,50}?)[.:]\s+([\s\S]+)$/;
/** Words that name a kind of text, Russian and Kazakh. */
const KINDS = /(объявлени|справк|памятк|новост|расписани|инструкци|сообщени|письм|заметк|афиш|правил|меню|хабарландыру|анықтама|жаднама|жаңалық|кесте|нұсқаулық|хабарлама|ереже)/i;

/**
 * The kind of a source text, when the text names it at the start:
 * «Объявление. Кружок…» → «Объявление» and the rest; «Справка. …»,
 * «Памятка на ферме «Акжол». …», «Новость районной газеты: «…»». Only a
 * short start (up to five words) with a word for a kind of text counts:
 * «Бабушка научила Айсулу печь баурсаки.» is the text itself.
 */
export function sourceOf(body: string): { label: string | null; text: string } {
  const m = LABEL.exec(body.trim());
  const label = m?.[1]?.trim();
  if (!m || !label || label.split(/\s+/).length > 5 || !KINDS.test(label)) return { label: null, text: body };
  return { label, text: m[2]! };
}

/**
 * The text split around the evidence phrase, for the yellow marker of the
 * worked example. Null when the phrase is not in the text.
 */
export function splitEvidence(text: string, evidence: string | undefined): [string, string, string] | null {
  if (!evidence) return null;
  const at = text.indexOf(evidence);
  if (at < 0) return null;
  return [text.slice(0, at), evidence, text.slice(at + evidence.length)];
}

/** The first sentence: «почему» of the worked example in one line. */
export function firstSentence(text: string): string {
  const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(text.trim());
  return (m ? m[0] : text).trim();
}
