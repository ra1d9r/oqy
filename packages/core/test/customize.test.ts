import { describe, expect, it } from 'vitest';
import { AccountSettings } from '../src/accounts';
import { DEFAULT_LOOK, FLAME_COLORS, FLAME_SHAPES, TILE_BGS, TILE_PATTERNS, Look, flamePhase, isUnlocked, resolveLook } from '../src/customize';

const none = { bestStreak: 0, achievements: new Set<never>() };

describe('customisation', () => {
  it('opens presets by the best streak and by achievements', () => {
    expect(FLAME_COLORS.filter((c) => isUnlocked(c.unlock, none)).map((c) => c.id)).toEqual(['fire', 'sun']);
    expect(FLAME_COLORS.filter((c) => isUnlocked(c.unlock, { bestStreak: 7, achievements: new Set(['sleuth'] as const) })).map((c) => c.id)).toEqual([
      'fire',
      'sun',
      'sky',
      'mint',
      'violet',
    ]);
  });

  it('shows a locked or unknown choice as the default', () => {
    expect(resolveLook({ flameColor: 'gold', flameShape: 'nope', tile: 'mint' }, none)).toMatchObject({ color: { id: 'fire' }, shape: { id: 'classic' }, tile: { id: 'sun' } });
    expect(resolveLook({ flameColor: 'gold', flameShape: 'twin', tile: 'mint' }, { bestStreak: 30, achievements: new Set() })).toMatchObject({
      color: { id: 'gold' },
      shape: { id: 'twin' },
      tile: { id: 'mint' },
    });
    expect(resolveLook(undefined, none).color.id).toBe(DEFAULT_LOOK.flameColor);
  });

  it('opens tile patterns like the other presets; a look without one stays valid', () => {
    expect(resolveLook({ ...DEFAULT_LOOK, tilePattern: 'stars' }, none).pattern.id).toBe('none');
    expect(resolveLook({ ...DEFAULT_LOOK, tilePattern: 'stars' }, { bestStreak: 7, achievements: new Set() }).pattern.id).toBe('stars');
    expect(resolveLook({ ...DEFAULT_LOOK, tilePattern: 'zigzag' }, { bestStreak: 0, achievements: new Set(['allFormats'] as const) }).pattern.id).toBe('zigzag');
    expect(Look.safeParse({ flameColor: 'fire', flameShape: 'classic', tile: 'sun' }).success).toBe(true);
    expect(resolveLook({ flameColor: 'fire', flameShape: 'classic', tile: 'sun' }, none).pattern.id).toBe('none');
  });

  it('grows the flame with the current streak', () => {
    expect([0, 1, 2, 3, 6, 7, 29, 30, 100].map(flamePhase)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('has unique ids and a free default in every list', () => {
    for (const list of [FLAME_COLORS, FLAME_SHAPES, TILE_BGS, TILE_PATTERNS]) {
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
      expect(list[0]!.unlock.kind).toBe('free');
    }
  });

  it('keeps avatar and look in the account settings, both optional', () => {
    const base = { name: 'Аян', grade: 8, lang: 'ru' };
    expect(AccountSettings.safeParse(base).success).toBe(true);
    expect(AccountSettings.safeParse({ ...base, avatar: { color: '#3b7a57', pattern: 2 }, look: DEFAULT_LOOK }).success).toBe(true);
    expect(AccountSettings.safeParse({ ...base, avatar: { color: 'red', pattern: 2 } }).success).toBe(false);
  });
});
