import { describe, expect, it } from 'vitest';
import { AVATAR_IMAGE_MAX, AVATAR_PICTURES, AvatarStyle } from '../src';

describe('avatar: letter, picture or own photo', () => {
  const base = { color: '#2f6fd0', pattern: 1 };
  it('keeps old avatars valid and takes a picture of the set', () => {
    expect(AvatarStyle.safeParse(base).success).toBe(true);
    for (const picture of AVATAR_PICTURES) expect(AvatarStyle.safeParse({ ...base, picture }).success).toBe(true);
    expect(AvatarStyle.safeParse({ ...base, picture: 'dragon' }).success).toBe(false);
  });

  it('takes a small image data URL only', () => {
    const jpeg = `data:image/jpeg;base64,${'Ab9+/'.repeat(100)}=`;
    expect(AvatarStyle.safeParse({ ...base, image: jpeg }).success).toBe(true);
    expect(AvatarStyle.safeParse({ ...base, image: jpeg.replace('jpeg', 'png') }).success).toBe(true);
    expect(AvatarStyle.safeParse({ ...base, image: `data:image/jpeg;base64,${'A'.repeat(AVATAR_IMAGE_MAX)}` }).success).toBe(false);
    for (const bad of ['https://example.com/a.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'data:image/jpeg;base64,<script>']) {
      expect(AvatarStyle.safeParse({ ...base, image: bad }).success, bad).toBe(false);
    }
  });
});
