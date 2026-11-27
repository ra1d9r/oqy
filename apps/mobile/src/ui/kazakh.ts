import { fonts } from './theme';

/**
 * Unbounded, the display font, has no Kazakh letters: a heading with one of
 * them would be drawn in two fonts («Сәлем»: «ә» from a fallback). One rule
 * for every heading: if it holds a Kazakh letter, the whole of it is set in
 * Nunito Black. In the Kazakh interface every Cyrillic heading is (as PR #33
 * decided), so Kazakh screens keep one display face; Latin («oqy!») and
 * digits keep Unbounded. No React here: tested in Node.
 */
export const KAZAKH_LETTERS = /[әғқңөұүһӘҒҚҢӨҰҮҺ]/;
const CYRILLIC = /[Ѐ-ӿ]/;
const DISPLAY: ReadonlySet<string> = new Set([fonts.display, fonts.displayBold, fonts.displayBlack]);

export const hasKazakhLetters = (text: string): boolean => KAZAKH_LETTERS.test(text);

export const isDisplayFont = (family: string | undefined): boolean => !!family && DISPLAY.has(family);

/** The font to set `text` in instead of `family`, or undefined to keep `family`. */
export function displayFontFor(text: string, family: string | undefined, kazakhInterface: boolean): string | undefined {
  if (!isDisplayFont(family)) return undefined;
  return hasKazakhLetters(text) || (kazakhInterface && CYRILLIC.test(text)) ? fonts.black : undefined;
}
