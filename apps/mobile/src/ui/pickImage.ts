import { Platform } from 'react-native';
import { squareJpeg, type PickedPhoto } from './photo';

/** Own photo for the avatar: on the web for now (in the APK it needs an image picker, see the docs). */
export const canPickPhoto = Platform.OS === 'web' && typeof document !== 'undefined';

/**
 * Lets the student pick an image file, cuts the centre square, scales it to
 * AVATAR_PHOTO_SIDE and encodes it as JPEG, lowering the quality until it
 * fits AVATAR_IMAGE_MAX characters. Nothing leaves the device here; the
 * result is saved with the avatar like the colour.
 */
export function pickAvatarPhoto(): Promise<PickedPhoto> {
  return new Promise((resolve) => {
    if (!canPickPhoto) return resolve({ ok: false, reason: 'unreadable' });
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('cancel', () => resolve({ ok: false, reason: 'cancelled' }));
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file || !file.type.startsWith('image/')) return resolve({ ok: false, reason: 'unreadable' });
      const url = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(squareJpeg(img, img.naturalWidth, img.naturalHeight));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ ok: false, reason: 'unreadable' });
      };
      img.src = url;
    });
    input.click();
  });
}

export type { PickedPhoto };
