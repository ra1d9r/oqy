import { z } from 'zod';
import { CLASS_CODE_LENGTH, isClassCode, normalizeClassCode, type ClassStudentRow } from './classroom';

/**
 * A student's summary for the teacher that travels in a QR code, so it needs
 * no network on the student's phone: the teacher points a camera at it, and
 * the page it opens reads the card out of the part of the address after «#»
 * (which a browser never sends to a server). Name, levels, a week of
 * activity, weak topics: what the teacher sees in the cabinet, never answers.
 * Anyone can make such a card, so the teacher sees it marked as «получено по QR»
 * and dated, apart from what the server knows.
 */
export const ClassResultCard = z.strictObject({
  /** Format version. */
  v: z.literal(1),
  /** Class code. */
  k: z.string().length(CLASS_CODE_LENGTH),
  /** Name the student chose to show. */
  n: z.string().trim().min(1).max(40).nullable(),
  /** The day it was made (days since 1970-01-01, the student's calendar). */
  t: z.number().int().min(0).max(100_000),
  /** Reading and maths level, percent. */
  r: z.number().int().min(0).max(100).nullable(),
  m: z.number().int().min(0).max(100).nullable(),
  /** Answers and active days in the last seven days. */
  a: z.number().int().min(0).max(100_000),
  d: z.number().int().min(0).max(7),
  /** Weak topics, at most three. */
  w: z.array(z.string().min(1).max(80)).max(3),
});
export type ClassResultCard = z.infer<typeof ClassResultCard>;

/** Longer than this is not a card, whatever it says. */
export const MAX_RESULT_CARD_CHARS = 1200;

/** The card of one student, from their row of the class summary computed on their own phone. */
export function resultCardOf(row: Pick<ClassStudentRow, 'name' | 'reading' | 'math' | 'answers7' | 'activeDays7' | 'weak'>, classCode: string, today: number): ClassResultCard {
  return {
    v: 1,
    k: normalizeClassCode(classCode),
    n: row.name?.trim() ? row.name.trim().slice(0, 40) : null,
    t: today,
    r: row.reading,
    m: row.math,
    a: row.answers7,
    d: row.activeDays7,
    w: row.weak.slice(0, 3),
  };
}

// --- text <-> bytes <-> base64url, with no platform helpers (Hermes, Node and browsers all differ) ---

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function utf8(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** UTF-8 to text; null when the bytes are not valid UTF-8. */
function fromUtf8(bytes: number[]): string | null {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]!;
    const len = b < 0x80 ? 1 : b >= 0xc2 && b < 0xe0 ? 2 : b >= 0xe0 && b < 0xf0 ? 3 : b >= 0xf0 && b < 0xf5 ? 4 : 0;
    if (!len || i + len > bytes.length) return null;
    let c = len === 1 ? b : b & (0xff >> (len + 1));
    for (let k = 1; k < len; k++) {
      const next = bytes[i + k]!;
      if ((next & 0xc0) !== 0x80) return null;
      c = (c << 6) | (next & 63);
    }
    if (c > 0x10ffff || (c >= 0xd800 && c < 0xe000)) return null;
    out += String.fromCodePoint(c);
    i += len;
  }
  return out;
}

function toBase64Url(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63]!;
    if (i + 2 < bytes.length) out += B64[n & 63]!;
  }
  return out;
}

function fromBase64Url(text: string): number[] | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4);
    let n = 0;
    for (const ch of chunk) n = (n << 6) | B64.indexOf(ch);
    n <<= 6 * (4 - chunk.length);
    out.push((n >> 16) & 255);
    if (chunk.length > 2) out.push((n >> 8) & 255);
    if (chunk.length > 3) out.push(n & 255);
  }
  return out;
}

/** The card as URL-safe text (letters, digits, «-» and «_»). */
export function encodeResultCard(card: ClassResultCard): string {
  return toBase64Url(utf8(JSON.stringify(ClassResultCard.parse(card))));
}

/** The card out of such text; null for anything else (a broken scan, another version, an invented field). */
export function decodeResultCard(text: string): ClassResultCard | null {
  const clean = text.trim();
  if (!clean || clean.length > MAX_RESULT_CARD_CHARS) return null;
  const bytes = fromBase64Url(clean);
  const json = bytes ? fromUtf8(bytes) : null;
  if (json === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = ClassResultCard.safeParse(value);
  return parsed.success && isClassCode(parsed.data.k) ? { ...parsed.data, k: normalizeClassCode(parsed.data.k) } : null;
}
