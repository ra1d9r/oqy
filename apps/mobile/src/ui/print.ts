import { Platform } from 'react-native';

/** Printing a page of our own is a browser thing; the phone app shares text instead. */
export const canPrint = Platform.OS === 'web' && typeof document !== 'undefined';

/**
 * Prints (or saves as PDF) a ready HTML page. It goes through a hidden frame,
 * so there is no pop-up for a blocker to stop and the app stays where it is.
 */
export function printHtml(html: string): void {
  if (!canPrint) return;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const cleanup = () => window.setTimeout(() => frame.remove(), 1000);
  win.addEventListener('afterprint', cleanup);
  // A beat for the frame to lay the page out before the print dialog asks for it.
  window.setTimeout(() => {
    win.focus();
    win.print();
    // Browsers that never fire afterprint: remove the frame anyway after a while.
    window.setTimeout(() => frame.remove(), 60_000);
  }, 150);
}
