import { z } from 'zod';
import type { AchievementId } from './stats';

/**
 * Customisation (stage 8): the avatar and the streak flame with the
 * background and the pattern of its tile on the home screen. Presets only, no free colours.
 * Some presets open with the best streak or an achievement; both are counted
 * from the log, so every device of the student opens the same ones. The flame
 * also grows with the current streak (its phase). No pets, no penalties.
 */

/** Picture avatars drawn for the app (no photos of anyone, no outside art). */
export const AVATAR_PICTURES = ['fox', 'cat', 'owl', 'bear', 'rabbit', 'leopard', 'eagle', 'penguin'] as const;
export type AvatarPicture = (typeof AVATAR_PICTURES)[number];
/** An own photo is cut on the device to a 128 px square JPEG: usually 6–12 KB, never more than this many characters. */
export const AVATAR_IMAGE_MAX = 24_000;

/**
 * The avatar: a colour and, on top, one of three things — the first letter
 * of the name with a pattern (default), a picture from AVATAR_PICTURES, or
 * the student's own photo as a small data URL. `picture` and `image` are
 * optional, so avatars saved before them stay valid; a photo wins over a
 * picture, a picture over the letter.
 */
export const AvatarStyle = z.strictObject({
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  pattern: z.number().int().min(0).max(3),
  picture: z.enum(AVATAR_PICTURES).optional(),
  image: z
    .string()
    .max(AVATAR_IMAGE_MAX)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/)
    .optional(),
});
export type AvatarStyle = z.infer<typeof AvatarStyle>;

/** Ids, not colours: an unknown or still locked id falls back to the default when shown. */
export const Look = z.strictObject({
  flameColor: z.string().min(1).max(32),
  flameShape: z.string().min(1).max(32),
  tile: z.string().min(1).max(32),
  /** Optional, so looks saved before patterns stay valid. */
  tilePattern: z.string().min(1).max(32).optional(),
});
export type Look = z.infer<typeof Look>;

export type Unlock = { kind: 'free' } | { kind: 'streak'; days: number } | { kind: 'achievement'; id: AchievementId };

export interface FlameColor {
  id: string;
  outer: string;
  inner: string;
  unlock: Unlock;
}
export interface FlameShape {
  id: string;
  unlock: Unlock;
}
export interface TileBg {
  id: string;
  color: string;
  unlock: Unlock;
}

export interface TilePatternPreset {
  id: string;
  unlock: Unlock;
}

const free: Unlock = { kind: 'free' };

export const FLAME_COLORS: readonly FlameColor[] = [
  { id: 'fire', outer: '#ff8a4c', inner: '#ffd45e', unlock: free },
  { id: 'sun', outer: '#ffc93d', inner: '#fff0c4', unlock: free },
  { id: 'sky', outer: '#5b9cf0', inner: '#dcedff', unlock: { kind: 'streak', days: 3 } },
  { id: 'mint', outer: '#2fbf8a', inner: '#c9f2e0', unlock: { kind: 'streak', days: 7 } },
  { id: 'berry', outer: '#e0567a', inner: '#ffd1dc', unlock: { kind: 'achievement', id: 'firstZhumbak' } },
  { id: 'violet', outer: '#8a5cf0', inner: '#e3d8ff', unlock: { kind: 'achievement', id: 'sleuth' } },
  { id: 'gold', outer: '#e0a300', inner: '#fff3b0', unlock: { kind: 'streak', days: 30 } },
];

export const FLAME_SHAPES: readonly FlameShape[] = [
  { id: 'classic', unlock: free },
  { id: 'round', unlock: { kind: 'streak', days: 3 } },
  { id: 'tall', unlock: { kind: 'achievement', id: 'allFormats' } },
  { id: 'twin', unlock: { kind: 'streak', days: 14 } },
];

export const TILE_BGS: readonly TileBg[] = [
  { id: 'sun', color: '#fff0c4', unlock: free },
  { id: 'sky', color: '#dcedff', unlock: free },
  { id: 'white', color: '#ffffff', unlock: free },
  { id: 'mint', color: '#dcf3e9', unlock: { kind: 'streak', days: 3 } },
  { id: 'peach', color: '#ffe1d1', unlock: { kind: 'streak', days: 7 } },
  { id: 'lilac', color: '#ece3ff', unlock: { kind: 'achievement', id: 'offlineHero' } },
];

/** A pattern over the tile's colour, drawn by the app (see TilePattern on the phone). */
export const TILE_PATTERNS: readonly TilePatternPreset[] = [
  { id: 'none', unlock: free },
  { id: 'dots', unlock: free },
  { id: 'stripes', unlock: free },
  { id: 'waves', unlock: { kind: 'streak', days: 3 } },
  { id: 'stars', unlock: { kind: 'streak', days: 7 } },
  { id: 'zigzag', unlock: { kind: 'achievement', id: 'allFormats' } },
  { id: 'ornament', unlock: { kind: 'streak', days: 14 } },
];

export const DEFAULT_LOOK: Look = { flameColor: 'fire', flameShape: 'classic', tile: 'sun', tilePattern: 'none' };

export interface Progress {
  /** Best streak ever, in days: an opened preset stays open when the streak breaks. */
  bestStreak: number;
  achievements: ReadonlySet<AchievementId>;
}

export function isUnlocked(unlock: Unlock, p: Progress): boolean {
  if (unlock.kind === 'free') return true;
  if (unlock.kind === 'streak') return p.bestStreak >= unlock.days;
  return p.achievements.has(unlock.id);
}

/** The look as shown: a saved id that is unknown or not open yet gives way to the default. */
export function resolveLook(look: Partial<Look> | undefined, p: Progress): { color: FlameColor; shape: FlameShape; tile: TileBg; pattern: TilePatternPreset } {
  const pick = <T extends { id: string; unlock: Unlock }>(list: readonly T[], id: string | undefined, fallback: string): T =>
    list.find((x) => x.id === id && isUnlocked(x.unlock, p)) ?? list.find((x) => x.id === fallback)!;
  return {
    color: pick(FLAME_COLORS, look?.flameColor, DEFAULT_LOOK.flameColor),
    shape: pick(FLAME_SHAPES, look?.flameShape, DEFAULT_LOOK.flameShape),
    tile: pick(TILE_BGS, look?.tile, DEFAULT_LOOK.tile),
    pattern: pick(TILE_PATTERNS, look?.tilePattern, 'none'),
  };
}

/**
 * The flame's phase by the current streak: 0 — no streak (the flame is
 * grey), 1 — 1–2 days, 2 — 3–6, 3 — 7–29, 4 — 30 and more.
 */
export function flamePhase(currentStreak: number): 0 | 1 | 2 | 3 | 4 {
  if (currentStreak <= 0) return 0;
  if (currentStreak < 3) return 1;
  if (currentStreak < 7) return 2;
  if (currentStreak < 30) return 3;
  return 4;
}

/** Size of the flame by phase, relative to the base size. */
export const FLAME_SCALE = [0.78, 0.88, 1, 1.12, 1.24] as const;

/**
 * Picture avatars open like the flame presets: four from the start, the rest
 * with the best streak or an achievement (what is open stays open).
 */
export const AVATAR_PICTURE_UNLOCKS: Record<AvatarPicture, Unlock> = {
  fox: free,
  cat: free,
  owl: free,
  bear: free,
  rabbit: { kind: 'streak', days: 3 },
  penguin: { kind: 'streak', days: 7 },
  eagle: { kind: 'streak', days: 30 },
  leopard: { kind: 'achievement', id: 'sleuth' },
};

/** The avatar as shown: a picture still locked gives way to the letter (the photo and the colour stay). */
export function resolveAvatar<A extends { picture?: AvatarPicture }>(avatar: A | undefined, p: Progress): A | undefined {
  if (!avatar?.picture || isUnlocked(AVATAR_PICTURE_UNLOCKS[avatar.picture], p)) return avatar;
  const { picture: _locked, ...rest } = avatar;
  return rest as A;
}
