import { createContext, isValidElement, type ReactNode } from 'react';
import { fonts } from './theme';

/**
 * Unbounded, the display font, has no Kazakh letters (ә ғ қ ң ө ұ ү һ): the
 * browser or Android would draw them from another font in the middle of a
 * word. So in Kazakh, display text set in Cyrillic uses Nunito of the same
 * weight; digits and the Latin logo keep Unbounded.
 */
export const KazakhScript = createContext(false);

const KAZAKH_DISPLAY: Record<string, string> = {
  [fonts.display]: fonts.black,
  [fonts.displayBold]: fonts.extra,
  [fonts.displayBlack]: fonts.black,
};

const CYRILLIC = /[Ѐ-ӿ]/;

/** The plain text inside children, nested Txt included. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** The font to use instead of `family`, or undefined to keep it. */
export function kazakhDisplayFont(kazakh: boolean, family: string | undefined, children: ReactNode): string | undefined {
  if (!kazakh || !family) return undefined;
  const swap = KAZAKH_DISPLAY[family];
  return swap && CYRILLIC.test(textOf(children)) ? swap : undefined;
}
