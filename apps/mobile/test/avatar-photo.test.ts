import { describe, expect, it } from 'vitest';
import { AVATAR_IMAGE_MAX } from '@orleu/core';
import { AVATAR_PHOTO_SIDE, squareJpeg } from '../src/ui/photo';
import { AVATAR_PICTURE_SVG } from '../src/ui/avatarPictures';

/** A canvas that records the crop and returns JPEGs that shrink with the quality. */
function fakeDoc(sizeAt: (quality: number) => number) {
  const drawn: number[][] = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillStyle: '', fillRect: () => undefined, drawImage: (...args: unknown[]) => drawn.push(args.slice(1) as number[]) }),
    toDataURL: (_type: string, q: number) => `data:image/jpeg;base64,${'A'.repeat(sizeAt(q))}`,
  };
  return { doc: { createElement: () => canvas } as unknown as Document, drawn, canvas };
}

describe('own photo for the avatar', () => {
  it('cuts the centre square and scales it to the avatar side', () => {
    const f = fakeDoc(() => 8_000);
    const out = squareJpeg({} as CanvasImageSource, 800, 600, f.doc);
    expect(out.ok).toBe(true);
    expect(f.drawn[0]).toEqual([100, 0, 600, 600, 0, 0, AVATAR_PHOTO_SIDE, AVATAR_PHOTO_SIDE]);
    expect([f.canvas.width, f.canvas.height]).toEqual([AVATAR_PHOTO_SIDE, AVATAR_PHOTO_SIDE]);
  });

  it('lowers the quality until it fits, and gives up on a photo that never does', () => {
    const fits = squareJpeg({} as CanvasImageSource, 300, 300, fakeDoc((q) => (q > 0.6 ? AVATAR_IMAGE_MAX * 2 : 9_000)).doc);
    expect(fits.ok && fits.image.length).toBeLessThanOrEqual(AVATAR_IMAGE_MAX);
    expect(squareJpeg({} as CanvasImageSource, 300, 300, fakeDoc(() => AVATAR_IMAGE_MAX * 2).doc)).toEqual({ ok: false, reason: 'too_big' });
    expect(squareJpeg({} as CanvasImageSource, 0, 300, fakeDoc(() => 1).doc)).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('has a drawing for every picture of the set', () => {
    for (const xml of Object.values(AVATAR_PICTURE_SVG)) expect(xml).toMatch(/^<svg [^>]*viewBox="0 0 100 100">.*<\/svg>$/);
  });
});
