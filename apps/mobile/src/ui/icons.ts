/**
 * Our own line icons on a 24×24 grid: one stroke width, round caps. The
 * markup is the inside of an <svg>; Icon.tsx and Icon.web.tsx wrap it.
 */
export const ICONS = {
  home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  practice: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.3-3.6 4.3-5.5 7.5-5.5s6.2 1.9 7.5 5.5"/>',
  lens: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 20.5 20.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14"/>',
  wifiOff: '<path d="M3 3l18 18M8.8 16.2a4.5 4.5 0 0 1 6.4 0M5.5 12.8a9.5 9.5 0 0 1 4-2.2M18.5 12.8a9.5 9.5 0 0 0-1.6-1.2M2.5 9.3a14.5 14.5 0 0 1 3.6-2.4M21.5 9.3A14.5 14.5 0 0 0 11 5.5"/><circle cx="12" cy="19.5" r=".6"/>',
  cloud: '<path d="M7 18h10.5a4 4 0 0 0 .6-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  book: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
  sigma: '<path d="M17 5H7l5.5 7L7 19h10"/>',
  doc: '<path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5V8h4M9.5 12h5M9.5 15.5h5"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  text: '<path d="M3 18 7.5 6 12 18M4.7 14h5.6M14.5 11.5a2.5 2.5 0 0 1 4.5 1.5V18m0-4h-2.5a2 2 0 0 0 0 4c1.4 0 2.5-1 2.5-2.5"/>',
  refresh: '<path d="M19 8a7.5 7.5 0 1 0 .9 6M19.5 3.5V8H15"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  logout: '<path d="M14 4H6v16h8M10 12h10M17 9l3 3-3 3"/>',
  mail: '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 7l8 6 8-6"/>',
  highlight: '<path d="M4 20h7M14.5 4.5l5 5-8 8H7v-4.5z"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  question: '<path d="M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7V14"/><circle cx="12" cy="18" r=".6"/>',
  bug: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
} as const;

export type IconName = keyof typeof ICONS;
export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const iconXml = ({ name, size = 22, color = '#1d1b3a', strokeWidth = 1.8 }: IconProps) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${ICONS[name]}</svg>`;
