import { describe, expect, it } from 'vitest';
import { decodeResultCard, encodeResultCard, resultCardOf, type ClassResultCard } from '@orleu/core';
import { qrMatrix, qrSvg } from '../src/logic/qr';
import { studentClassRow } from '../src/logic/stats';
import { AppStore, type ReceivedCard } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const card = (over: Partial<ClassResultCard> = {}): ClassResultCard => ({ v: 1, k: 'ABC234', n: 'Айгерим', t: 20_600, r: 56, m: 70, a: 12, d: 4, w: ['read.comprehension'], ...over });
const got = (c: ClassResultCard, at = '2026-11-27T10:00:00.000Z'): ReceivedCard => ({ card: c, receivedAt: at });

describe('QR code', () => {
  it('is a square of modules with the three finder squares in its corners', () => {
    const m = qrMatrix('https://orleu-literacy.onrender.com/teacher#r=abc');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    const n = m.length;
    // The corner module of each finder pattern is dark: top-left, top-right, bottom-left (not bottom-right).
    expect([m[0]![0], m[0]![n - 1], m[n - 1]![0], m[n - 1]![n - 1]]).toEqual([true, true, true, false]);
  });

  it('is the same every time for the same text, and bigger for longer text', () => {
    expect(qrMatrix('same')).toEqual(qrMatrix('same'));
    expect(qrMatrix('x'.repeat(250)).length).toBeGreaterThan(qrMatrix('x').length);
  });

  it('carries a whole student link: the origin and a card of a real student', () => {
    const link = `https://orleu-literacy.onrender.com/teacher#r=${encodeResultCard(card({ n: 'Айгерим Нұрланқызы', w: ['read.comprehension', 'math.percent', 'read.critical'] }))}`;
    expect(link.length).toBeLessThan(330);
    expect(() => qrMatrix(link)).not.toThrow();
    // Version 40 holds about 2950 bytes; a card must stay far under what makes a code hard to scan.
    expect(qrMatrix(link).length).toBeLessThanOrEqual(65);
  });

  it('draws as a white SVG with a quiet zone, no scripts', () => {
    const svg = qrSvg('hello', 200);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('width="200"');
    expect(svg).not.toMatch(/<script|onload/i);
    const n = qrMatrix('hello').length;
    expect(svg).toContain(`viewBox="0 0 ${n + 8} ${n + 8}"`);
  });
});

describe('from the student to the teacher', () => {
  it('a student with no answers gives a card the teacher can read: name, class code, no levels', () => {
    const row = studentClassRow([], [], null, 'Ерлан', new Date('2026-11-27T10:00:00+05:00'));
    const sent = decodeResultCard(encodeResultCard(resultCardOf(row, 'abc 234', 20_600)));
    expect(sent).toEqual({ v: 1, k: 'ABC234', n: 'Ерлан', t: 20_600, r: null, m: null, a: 0, d: 0, w: [] });
  });
});

describe('cards received by the teacher', () => {
  const fresh = () => new AppStore(new MemoryKeyValueStore());

  it('keeps one card per student and class: a newer card replaces, an older one changes nothing', async () => {
    const store = fresh();
    await store.saveReceivedCard(got(card({ t: 20_600, r: 50 })));
    await store.saveReceivedCard(got(card({ t: 20_601, r: 60 })));
    await store.saveReceivedCard(got(card({ t: 20_599, r: 10 })));
    const list = await store.loadReceivedCards();
    expect(list).toHaveLength(1);
    expect(list[0]!.card).toMatchObject({ t: 20_601, r: 60 });
  });

  it('tells two students apart, and the same name in two classes', async () => {
    const store = fresh();
    await store.saveReceivedCard(got(card({ n: 'А' })));
    await store.saveReceivedCard(got(card({ n: 'Б' })));
    await store.saveReceivedCard(got(card({ n: 'А', k: 'XYZ789' })));
    expect((await store.loadReceivedCards()).map((c) => `${c.card.k}:${c.card.n}`).sort()).toEqual(['ABC234:А', 'ABC234:Б', 'XYZ789:А']);
  });

  it('clears one class and leaves the others', async () => {
    const store = fresh();
    await store.saveReceivedCard(got(card({ n: 'А' })));
    await store.saveReceivedCard(got(card({ n: 'Б', k: 'XYZ789' })));
    await store.clearReceivedCards('ABC234');
    expect((await store.loadReceivedCards()).map((c) => c.card.k)).toEqual(['XYZ789']);
    await store.clearReceivedCards('XYZ789');
    expect(await store.loadReceivedCards()).toEqual([]);
  });

  it('does not outlive a student signing out: it is the teacher\'s, not the student\'s', async () => {
    const store = fresh();
    await store.saveReceivedCard(got(card()));
    await store.clearAll();
    expect(await store.loadReceivedCards()).toHaveLength(1);
  });
});
