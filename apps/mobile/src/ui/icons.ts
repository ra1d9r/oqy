/**
 * Our own line icons on a 24×24 grid. A dozen paths instead of an icon font
 * (about 400 KB): the first visit over a slow network stays small.
 */
export const ICONS = {
  panel: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  book: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13',
  chart: 'M4 20h16M7 20v-6M12 20V9M17 20V4',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  tasks: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 12l3 3 5-6',
  sparkles: 'M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9zM19 16v5M16.5 18.5h5',
  sync: 'M20 11A8 8 0 0 0 5.7 7L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4l1.7-2M20 20v-5h-5',
  flame: 'M12 3c.8 3.6 5.5 5.6 5.5 10.6a5.5 5.5 0 0 1-11 0c0-2.3 1-3.9 2.3-5.1.2 1.7.9 2.6 1.9 3C10.3 8.5 10.7 5.7 12 3z',
  medal: 'M8 3l4 6 4-6M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 12.5v5',
  cloudOff: 'M4 4l16 16M9.5 6.3A6 6 0 0 1 17.7 10.5 4 4 0 0 1 20.5 16M6.5 9.5A4.5 4.5 0 0 0 7 18.5h10',
  replay: 'M4.6 9A8 8 0 1 1 4 12M4 4v5h5',
  chevronRight: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
} as const;
export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: number;
  color: string;
}
