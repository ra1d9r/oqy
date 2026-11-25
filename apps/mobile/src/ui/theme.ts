/** Design tokens. Light theme only, system fonts. */
export const colors = {
  bg: '#FBFAF9',
  surface: '#FFFFFF',
  panel: '#F7F5F4',
  text: '#202124',
  muted: '#5B6070',
  border: '#C5CEDE',
  line: '#E1E4EA',
  primary: '#0057D9',
  primaryPressed: '#0047B3',
  onPrimary: '#FFFFFF',
  primarySoft: '#E6EFFB',
  navy: '#274779',
  /** Bars and graphics only: too light for text. */
  teal: '#55AAB1',
  calendar: '#B5DADD',
  /** Icons of what is not earned yet. */
  faint: '#A3A9B5',
  orange: '#CC4D00',
  orangeSoft: '#FDEEE7',
  good: '#2B7349',
  goodSoft: '#E3F1E8',
  warn: '#8A5A12',
  warnSoft: '#F7EEDC',
  info: '#274779',
  infoSoft: '#E9EDF5',
  track: '#E8E8E8',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Content never gets wider than this, on a phone or a desktop. */
export const COLUMN_WIDTH = 640;
