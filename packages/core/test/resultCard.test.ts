import { describe, expect, it } from 'vitest';
import { MAX_RESULT_CARD_CHARS, decodeResultCard, encodeResultCard, resultCardOf, type ClassResultCard } from '../src';

/** Node's own base64url, as an independent reference (the core has no Node types). */
const node = (globalThis as unknown as { Buffer: { from(data: string | number[], enc?: string): { toString(enc: string): string } } }).Buffer;
const b64 = (text: string) => node.from(text, 'utf8').toString('base64url');

const card: ClassResultCard = { v: 1, k: 'ABC234', n: 'Айгерим Нұрланқызы', t: 20_600, r: 56, m: null, a: 12, d: 4, w: ['read.comprehension', 'math.percent'] };
const row = { name: ' Ерлан ', reading: 41, math: 70, answers7: 9, activeDays7: 3, weak: ['a', 'b', 'c', 'd'] };

describe('result card', () => {
  it('goes through text and back unchanged, Kazakh letters included', () => {
    const text = encodeResultCard(card);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeResultCard(text)).toEqual(card);
  });

  it('is short enough for a QR code: well under a few hundred characters', () => {
    expect(encodeResultCard(card).length).toBeLessThan(300);
  });

  it('matches the same bytes as the platform base64 (so another phone reads it the same)', () => {
    const text = encodeResultCard(card);
    const platform = b64(JSON.stringify(card));
    expect(text).toBe(platform);
  });

  it('is built from a student row: a trimmed name, at most three weak topics, a class code in capitals', () => {
    expect(resultCardOf(row, 'abc-234', 20_600)).toEqual({ v: 1, k: 'ABC234', n: 'Ерлан', t: 20_600, r: 41, m: 70, a: 9, d: 3, w: ['a', 'b', 'c'] });
    expect(resultCardOf({ ...row, name: null }, 'ABC234', 1).n).toBeNull();
    expect(resultCardOf({ ...row, name: '   ' }, 'ABC234', 1).n).toBeNull();
    expect(resultCardOf({ ...row, name: 'x'.repeat(80) }, 'ABC234', 1).n).toHaveLength(40);
  });

  it('refuses anything that is not a card', () => {
    const good = encodeResultCard(card);
    expect(decodeResultCard('')).toBeNull();
    expect(decodeResultCard('   ')).toBeNull();
    expect(decodeResultCard('not base64!')).toBeNull();
    expect(decodeResultCard(good.slice(0, -3))).toBeNull();
    expect(decodeResultCard('A'.repeat(MAX_RESULT_CARD_CHARS + 1))).toBeNull();
    expect(decodeResultCard(b64('not json'))).toBeNull();
    expect(decodeResultCard(node.from([0xff, 0xfe, 0xfd]).toString('base64url'))).toBeNull();
  });

  it('refuses another version, an extra field, a level out of range, a bad class code', () => {
    const put = (c: unknown) => b64(JSON.stringify(c));
    expect(decodeResultCard(put({ ...card, v: 2 }))).toBeNull();
    expect(decodeResultCard(put({ ...card, secret: 'x' }))).toBeNull();
    expect(decodeResultCard(put({ ...card, r: 101 }))).toBeNull();
    expect(decodeResultCard(put({ ...card, d: 8 }))).toBeNull();
    expect(decodeResultCard(put({ ...card, w: ['a', 'b', 'c', 'd'] }))).toBeNull();
    expect(decodeResultCard(put({ ...card, k: 'ABC23O' }))).toBeNull();
    expect(decodeResultCard(put({ ...card, n: '' }))).toBeNull();
    expect(decodeResultCard(put(card))).toEqual(card);
  });

  it('does not let encode make a card the reader would refuse', () => {
    expect(() => encodeResultCard({ ...card, r: 500 })).toThrow();
  });
});
