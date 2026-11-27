import { AVATAR_IMAGE_MAX } from '@orleu/core';

/** The result of picking a photo for the avatar. */
export type PickedPhoto = { ok: true; image: string } | { ok: false; reason: 'cancelled' | 'unreadable' | 'too_big' };

/** Side of the square the photo is cut to, in pixels. */
export const AVATAR_PHOTO_SIDE = 128;

/** The centre square of an image as a small JPEG data URL. Exported for tests with a fake canvas. */
export function squareJpeg(source: CanvasImageSource, width: number, height: number, doc: Pick<Document, 'createElement'> = document): PickedPhoto {
  if (!width || !height) return { ok: false, reason: 'unreadable' };
  const side = Math.min(width, height);
  const canvas = doc.createElement('canvas') as HTMLCanvasElement;
  canvas.width = AVATAR_PHOTO_SIDE;
  canvas.height = AVATAR_PHOTO_SIDE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: false, reason: 'unreadable' };
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, AVATAR_PHOTO_SIDE, AVATAR_PHOTO_SIDE);
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, AVATAR_PHOTO_SIDE, AVATAR_PHOTO_SIDE);
  for (const quality of [0.82, 0.7, 0.58, 0.46, 0.34]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.startsWith('data:image/jpeg') && data.length <= AVATAR_IMAGE_MAX) return { ok: true, image: data };
  }
  return { ok: false, reason: 'too_big' };
}
