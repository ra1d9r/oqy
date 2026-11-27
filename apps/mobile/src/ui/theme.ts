import type { TextStyle } from 'react-native';

/**
 * Tokens of the approved design (design-preview v2).
 *
 * Four main colours: the paper background, ink, yellow and blue. Green and
 * red mean only "right" and "wrong". Routes keep their own coin colours
 * (see `routeColors`), nothing else may use them.
 */
export const colors = {
  bg: '#fbf7ef',
  surface: '#ffffff',
  paper: '#fffbf3',
  ink: '#1d1b3a',
  ink2: '#4a4868',
  ink3: '#8a88a3',
  line: '#e7e1d5',
  line2: '#d8d1c3',
  locked: '#f1eee8',

  sun: '#ffc93d',
  sunSoft: '#fff0c4',
  /** Main buttons. */
  button: '#ffd45e',
  /** Reading on bars and labels: the yellow readable on white. */
  sunInk: '#c98a00',
  sky: '#dcedff',
  blue: '#2f6fd0',
  info: '#e6eefb',
  tape: '#f8e015',

  ok: '#0f7f5b',
  okSoft: '#dcf3e9',
  bad: '#b3261e',
  badSoft: '#fde4e1',

  // Aliases kept for older screens.
  text: '#1d1b3a',
  muted: '#4a4868',
  border: '#d8d1c3',
  primary: '#1d1b3a',
  onPrimary: '#ffffff',
  good: '#0f7f5b',
  goodSoft: '#dcf3e9',
  warn: '#8a6400',
  warnSoft: '#fff0c4',
  track: '#e7e1d5',
} as const;

/** Coins of the routes screen: the one place with track colours. */
export const routeColors = {
  read: { color: '#e2552a', text: '#b2401b', soft: '#fde6db', coin: '#ffe6a5', rim: '#cbb885', done: '#decfa2', doneRim: '#8a8166', check: '#8a8166' },
  math: { color: '#178a66', text: '#11694e', soft: '#d9f1e6', coin: '#e3f6ec', rim: '#9ccbb4', done: '#8fd1b2', doneRim: '#4c8a6d', check: '#2f6b51' },
  lockCoin: '#e4e2dc',
  lockRim: '#bdbab2',
} as const;

/** Tints of tiles and boxes. */
export const tints = {
  sun: colors.sunSoft,
  sky: colors.sky,
  white: colors.surface,
  paper: colors.paper,
} as const;
export type Tint = keyof typeof tints;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 } as const;
export const radius = { sm: 12, md: 16, lg: 20 } as const;

/** Outline and hard shadow of everything that can be pressed. */
export const stroke = 2;
export const pressShadow = { boxShadow: `0px 3px 0px 0px ${colors.ink}` } as const;
/** The same shadow pushed in: a pressed button sits 2 px lower on it. */
export const pressedShadow = { boxShadow: `0px 1px 0px 0px ${colors.ink}` } as const;

/** Dialogs: a thicker outline and a short hard shadow. */
export const strokeThick = 2.5;
export const hardShadow = { boxShadow: `0px 2px 0px 0px ${colors.ink}` } as const;
/** The plate under the active tab. */
export const lavender = '#e4dcff';

/** Content never gets wider than a phone column on a desktop browser. */
export const COLUMN_WIDTH = 480;

export const fonts = {
  display: 'Unbounded_800ExtraBold',
  displayBold: 'Unbounded_700Bold',
  displayBlack: 'Unbounded_900Black',
  body: 'Nunito_500Medium',
  semi: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extra: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
} as const;

export const type = {
  d1: { fontFamily: fonts.display, fontSize: 27, lineHeight: 31, color: colors.ink },
  d2: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25, color: colors.ink },
  d3: { fontFamily: fonts.displayBold, fontSize: 16, lineHeight: 20, color: colors.ink },
  num: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: colors.ink },
  kicker: { fontFamily: fonts.black, fontSize: 11, lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.ink2 },
  label: { fontFamily: fonts.extra, fontSize: 15, lineHeight: 20, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink2 },
  small: { fontFamily: fonts.semi, fontSize: 13, lineHeight: 18, color: colors.ink2 },
  caption: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.ink3 },
  reading: { fontFamily: fonts.body, fontSize: 17, lineHeight: 29, color: colors.ink },
  button: { fontFamily: fonts.black, fontSize: 16, lineHeight: 20, color: colors.ink },
} as const satisfies Record<string, TextStyle>;
export type TypeName = keyof typeof type;
