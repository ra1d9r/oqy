import type { AvatarPicture } from '@orleu/core';

/**
 * Picture avatars drawn for the app in its own style: a dark outline, flat
 * colours, a face that fits the round avatar. Each sits on the avatar's
 * colour. ViewBox 0 0 100 100; the face fills about 80 % of it.
 */
const INK = '#1d1b3a';
const S = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const eye = (x: number, y: number, r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.3}" fill="#fff"/>`;
const cheeks = (y: number, dx = 22) => `<circle cx="${50 - dx}" cy="${y}" r="5" fill="#ff9aa8" opacity=".6"/><circle cx="${50 + dx}" cy="${y}" r="5" fill="#ff9aa8" opacity=".6"/>`;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;

export const AVATAR_PICTURE_SVG: Record<AvatarPicture, string> = {
  fox: svg(
    `<path d="M22 22 L40 40 L60 40 L78 22 L76 52 Q72 80 50 86 Q28 80 24 52 Z" fill="#ff8a4c" ${S}/>` +
      `<path d="M30 58 Q38 74 50 76 Q62 74 70 58 Q60 64 50 62 Q40 64 30 58 Z" fill="#fff6ea" ${S}/>` +
      `<path d="M28 28 L36 40 L28 44 Z M72 28 L64 40 L72 44 Z" fill="${INK}"/>` +
      eye(40, 52) +
      eye(60, 52) +
      `<path d="M46 66 L54 66 L50 71 Z" fill="${INK}" ${S}/>`,
  ),
  cat: svg(
    `<path d="M24 26 L36 38 Q50 32 64 38 L76 26 L78 56 Q76 82 50 84 Q24 82 22 56 Z" fill="#c9c3d8" ${S}/>` +
      `<path d="M28 32 L34 40 L29 44 Z M72 32 L66 40 L71 44 Z" fill="#ff9aa8"/>` +
      eye(40, 54) +
      eye(60, 54) +
      `<path d="M47 63 L53 63 L50 67 Z" fill="#ff7a8c" ${S}/>` +
      `<path d="M50 67 Q45 73 41 70 M50 67 Q55 73 59 70" fill="none" ${S}/>` +
      `<path d="M30 62 L16 59 M30 67 L16 69 M70 62 L84 59 M70 67 L84 69" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` +
      cheeks(66, 21),
  ),
  owl: svg(
    `<path d="M24 30 Q30 18 40 26 Q50 22 60 26 Q70 18 76 30 L78 60 Q76 84 50 86 Q24 84 22 60 Z" fill="#a0723f" ${S}/>` +
      `<path d="M30 70 Q50 92 70 70 Q60 76 50 76 Q40 76 30 70 Z" fill="#e8cfa6"/>` +
      `<circle cx="38" cy="48" r="12" fill="#fff6ea" ${S}/><circle cx="62" cy="48" r="12" fill="#fff6ea" ${S}/>` +
      eye(38, 48, 5) +
      eye(62, 48, 5) +
      `<path d="M45 58 L55 58 L50 67 Z" fill="#ffc93d" ${S}/>`,
  ),
  bear: svg(
    `<circle cx="27" cy="28" r="11" fill="#8a5a36" ${S}/><circle cx="73" cy="28" r="11" fill="#8a5a36" ${S}/>` +
      `<circle cx="27" cy="28" r="5" fill="#d9a77a"/><circle cx="73" cy="28" r="5" fill="#d9a77a"/>` +
      `<circle cx="50" cy="54" r="32" fill="#8a5a36" ${S}/>` +
      `<ellipse cx="50" cy="66" rx="14" ry="11" fill="#d9a77a" ${S}/>` +
      eye(39, 50) +
      eye(61, 50) +
      `<ellipse cx="50" cy="61" rx="5" ry="3.5" fill="${INK}"/>` +
      `<path d="M50 65 L50 70 M44 72 Q50 76 56 72" fill="none" ${S}/>`,
  ),
  rabbit: svg(
    `<path d="M34 48 Q24 6 36 8 Q46 10 44 46 Z M66 48 Q76 6 64 8 Q54 10 56 46 Z" fill="#f3efe9" ${S}/>` +
      `<path d="M36 40 Q32 16 36 14 Q40 16 40 40 Z M64 40 Q68 16 64 14 Q60 16 60 40 Z" fill="#ff9aa8"/>` +
      `<ellipse cx="50" cy="62" rx="28" ry="25" fill="#f3efe9" ${S}/>` +
      eye(40, 58) +
      eye(60, 58) +
      `<path d="M47 67 L53 67 L50 70 Z" fill="#ff7a8c" ${S}/>` +
      `<path d="M50 70 L50 75 M46 77 L54 77" fill="none" ${S}/>` +
      cheeks(68, 18),
  ),
  leopard: svg(
    `<circle cx="28" cy="30" r="9" fill="#e9e6df" ${S}/><circle cx="72" cy="30" r="9" fill="#e9e6df" ${S}/>` +
      `<circle cx="50" cy="56" r="31" fill="#e9e6df" ${S}/>` +
      `<g fill="#6b6a74"><circle cx="34" cy="40" r="3.2"/><circle cx="42" cy="34" r="2.6"/><circle cx="58" cy="34" r="2.6"/><circle cx="66" cy="40" r="3.2"/><circle cx="27" cy="58" r="3"/><circle cx="73" cy="58" r="3"/><circle cx="31" cy="70" r="2.4"/><circle cx="69" cy="70" r="2.4"/></g>` +
      `<ellipse cx="50" cy="68" rx="13" ry="10" fill="#fff" ${S}/>` +
      eye(40, 52, 4.4) +
      eye(60, 52, 4.4) +
      `<path d="M45 62 L55 62 L50 67 Z" fill="#ff7a8c" ${S}/>` +
      `<path d="M50 67 Q46 73 42 71 M50 67 Q54 73 58 71" fill="none" ${S}/>`,
  ),
  eagle: svg(
    `<path d="M22 44 Q26 16 50 16 Q74 16 78 44 L74 70 Q62 86 50 86 Q38 86 26 70 Z" fill="#7a4d2b" ${S}/>` +
      `<path d="M30 40 Q50 22 70 40 L68 62 Q50 74 32 62 Z" fill="#f3efe9" ${S}/>` +
      `<path d="M34 46 L46 50 M66 46 L54 50" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>` +
      eye(41, 53, 4) +
      eye(59, 53, 4) +
      `<path d="M42 60 Q50 56 58 60 Q58 70 50 76 Q52 68 46 64 Q44 62 42 60 Z" fill="#ffc93d" ${S}/>`,
  ),
  penguin: svg(
    `<path d="M50 16 Q80 18 80 54 Q80 86 50 86 Q20 86 20 54 Q20 18 50 16 Z" fill="#2f3048" ${S}/>` +
      `<path d="M50 30 Q68 32 68 56 Q68 80 50 80 Q32 80 32 56 Q32 32 50 30 Z" fill="#fff"/>` +
      eye(42, 50) +
      eye(58, 50) +
      `<path d="M44 59 L56 59 L50 66 Z" fill="#ffa53d" ${S}/>` +
      cheeks(64, 14),
  ),
};
