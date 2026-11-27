import qrcode from 'qrcode-generator';

/** The modules of a QR code for this text (true = dark), error correction L: the smallest code that carries it. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** The code as an SVG: dark modules on white with the quiet zone the scanners want (4 modules). */
export function qrSvg(text: string, size: number): string {
  const m = qrMatrix(text);
  const quiet = 4;
  const total = m.length + quiet * 2;
  const cells = m.flatMap((row, r) => row.flatMap((dark, c) => (dark ? [`M${c + quiet} ${r + quiet}h1v1h-1z`] : []))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${cells}" fill="#000000"/></svg>`;
}
