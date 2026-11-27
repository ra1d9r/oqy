import { createContext, isValidElement, type ReactNode } from 'react';
import { displayFontFor, isDisplayFont } from './kazakh';
import { fonts } from './theme';

/**
 * Display text and Kazakh letters: the rule is in ./kazakh.ts. Here only the
 * React side: whether the interface is Kazakh, and whether an outer heading
 * already switched, so a nested part («Сәлем, <name>») follows it and the
 * heading stays in one font.
 */
export const KazakhScript = createContext(false);
export const DisplaySwapped = createContext(false);

/** The plain text inside children, nested Txt included. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** The font to use instead of `family`, or undefined to keep it. */
export function kazakhDisplayFont(kazakh: boolean, family: string | undefined, children: ReactNode, insideSwapped = false): string | undefined {
  if (insideSwapped && isDisplayFont(family)) return fonts.black;
  return displayFontFor(textOf(children), family, kazakh);
}
