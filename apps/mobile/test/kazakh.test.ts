import { describe, expect, it } from 'vitest';
import { displayFontFor, hasKazakhLetters } from '../src/ui/kazakh';
import { fonts } from '../src/ui/theme';

describe('Kazakh letters in headings', () => {
  it('finds each of ә ғ қ ң ө ұ ү һ, small and capital', () => {
    for (const ch of 'әғқңөұүһӘҒҚҢӨҰҮҺ') expect(hasKazakhLetters(`с${ch}з`), ch).toBe(true);
    expect(hasKazakhLetters('Привет, мир')).toBe(false);
    expect(hasKazakhLetters('oqy!')).toBe(false);
  });

  it('sets a heading with a Kazakh letter wholly in Nunito Black, in any interface', () => {
    expect(displayFontFor('Сәлем!', fonts.display, false)).toBe(fonts.black);
    expect(displayFontFor('Жұмбақтар', fonts.displayBold, false)).toBe(fonts.black);
    expect(displayFontFor('ҚАЗАҚША', fonts.displayBlack, false)).toBe(fonts.black);
  });

  it('keeps one face on Kazakh screens: every Cyrillic heading there', () => {
    expect(displayFontFor('Профиль', fonts.display, true)).toBe(fonts.black);
    expect(displayFontFor('Профиль', fonts.display, false)).toBeUndefined();
  });

  it('leaves Latin, digits and body text alone', () => {
    expect(displayFontFor('oqy!', fonts.displayBlack, true)).toBeUndefined();
    expect(displayFontFor('12', fonts.display, true)).toBeUndefined();
    expect(displayFontFor('Сәлем', fonts.body, true)).toBeUndefined();
    expect(displayFontFor('Сәлем', undefined, true)).toBeUndefined();
  });
});
