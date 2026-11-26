import type { TextStyle, ViewStyle } from 'react-native';

/**
 * oqy! design tokens, taken from the Figma file (Android Compact 412×917).
 * One module, plain objects: no CSS variables.
 */
export const colors = {
  textPrimary: '#1d1b3a',
  textSecondary: '#3a3860',
  textOnDark: '#ffffff',
  borderStrong: '#1d1b3a',
  borderSoft: '#b3b0cf',
  bgSurface: '#ffffff',
  bgSurfaceWarm: '#fffbf3',
  /** Figma: bg-canvas. Third clue card in Жұмбақ. */
  bgCanvas: '#fff3e1',
  /** Figma: bg-sunken. Progress track on the shelf, clue card 2. */
  bgSunken: '#f8e3c3',
  bgNight: '#1d1b3a',

  brandPrimary: '#ff6b2c',
  brandPrimarySoft: '#ffe2d2',
  accentSun: '#ffc93d',
  accentSunSoft: '#fff0c4',
  accentMint: '#2fbf8f',
  accentMintSoft: '#d5f4e7',
  accentSky: '#3d9bff',
  accentSkySoft: '#dcedff',

  /** «Кнопка / Основная», active nav pill, «Рекомендуем» card (Figma #d7dded). */
  lavender: '#d7dded',
  /** Text on the «Рекомендуем» card (Figma #585858, 5:1 on lavender). */
  lavenderInk: '#585858',
  /** «Продолжить чтение» card background (Figma accent-lilac-soft). */
  lilacSoft: '#ece6ff',
  /** Reading progress on the shelf (Figma accent-lilac). Bars only. */
  lilac: '#8c72ff',
  /** «Продолжить чтение» button on the Roadmap. */
  sunButton: '#ffe6a5',
  /** «↓ Скачано» (Figma status-success, 5:1 on white). */
  success: '#0f7f5b',
  /** Errors and «неверно» (not in Figma: brand orange is too light for text). */
  danger: '#b3261e',
  dangerSoft: '#fde4e1',

  /** Greeting on Home (Figma #201800). */
  greeting: '#201800',
  /** Witness pills in Жұмбақ. */
  pill: '#f1ebea',
  /** Paper of the case file in Жұмбақ. */
  paper: '#ebeadf',
  /** Crime scene tape. */
  tape: '#f8e015',
  black: '#000000',
} as const;

export const fonts = {
  unboundedBlack: 'Unbounded_900Black',
  unboundedExtraBold: 'Unbounded_800ExtraBold',
  unboundedBold: 'Unbounded_700Bold',
  nunitoMedium: 'Nunito_500Medium',
  nunitoSemiBold: 'Nunito_600SemiBold',
  nunitoBold: 'Nunito_700Bold',
  nunitoExtraBold: 'Nunito_800ExtraBold',
  nunitoBlack: 'Nunito_900Black',
} as const;

/**
 * Text styles from Figma. Figma stores letterSpacing in PERCENT of the font
 * size (Kicker 8% → 0.88 px, Number −2% → −1.04 px): the values below are px.
 */
export const type = {
  wordmark: { fontFamily: fonts.unboundedBlack, fontSize: 20, lineHeight: 24, letterSpacing: -0.1 },
  displayXL: { fontFamily: fonts.unboundedBlack, fontSize: 30, lineHeight: 36, letterSpacing: -0.3 },
  displayNumber: { fontFamily: fonts.unboundedBlack, fontSize: 52, lineHeight: 52, letterSpacing: -1.04 },
  displayL: { fontFamily: fonts.unboundedExtraBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.11 },
  displayM: { fontFamily: fonts.unboundedBold, fontSize: 17, lineHeight: 22 },
  bodyReading: { fontFamily: fonts.nunitoMedium, fontSize: 18, lineHeight: 29 },
  bodyL: { fontFamily: fonts.nunitoSemiBold, fontSize: 16, lineHeight: 23 },
  bodyM: { fontFamily: fonts.nunitoMedium, fontSize: 15, lineHeight: 21 },
  labelL: { fontFamily: fonts.nunitoExtraBold, fontSize: 16, lineHeight: 20 },
  labelM: { fontFamily: fonts.nunitoBold, fontSize: 14, lineHeight: 18 },
  caption: { fontFamily: fonts.nunitoSemiBold, fontSize: 12, lineHeight: 16 },
  kicker: { fontFamily: fonts.nunitoBlack, fontSize: 11, lineHeight: 14, letterSpacing: 0.88, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const radius = { sm: 10, md: 16, lg: 24, full: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20 } as const;

/** Side margin of every screen. */
export const screenPadding = spacing.xl;

/** Outline of cards and buttons. */
export const stroke = 2.5;

/** Smallest touch target. */
export const minTouch = 44;

/**
 * «Tactile» hard bottom shadow (Figma Shadow/Tactile-sm: #1d1b3a, 0/2, blur 0).
 *
 * The iOS-style fields are kept for reference, but the style uses `boxShadow`
 * (React Native ≥ 0.76, works on Android, iOS and web): `elevation` on Android
 * draws a soft grey blur, which is not the flat dark offset from Figma.
 */
export const shadowSpec = {
  shadowColor: colors.borderStrong,
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 1,
  shadowRadius: 0,
} as const;

export const shadows = {
  tactile: { boxShadow: `0px 2px 0px 0px ${colors.borderStrong}` },
  /** Pressed state: the card sinks onto its shadow. */
  pressed: { boxShadow: `0px 0px 0px 0px ${colors.borderStrong}`, transform: [{ translateY: 2 }] },
  none: {},
} as const satisfies Record<string, ViewStyle>;

/** Card fills used across screens. */
export const tones = {
  white: colors.bgSurface,
  warm: colors.bgSurfaceWarm,
  peach: colors.brandPrimarySoft,
  sun: colors.accentSunSoft,
  mint: colors.accentMintSoft,
  sky: colors.accentSkySoft,
  lavender: colors.lavender,
  lilac: colors.lilacSoft,
} as const;

export type Tone = keyof typeof tones;

/** Content never gets wider than a phone column on a desktop browser. */
export const COLUMN_WIDTH = 480;
