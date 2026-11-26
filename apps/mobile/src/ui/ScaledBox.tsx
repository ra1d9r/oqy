import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

type Props = { baseWidth: number; baseHeight: number; children: ReactNode };

/**
 * Hand-placed Figma compositions (clue cards, the roadmap path) are kept in
 * their Figma coordinates and scaled down to narrower phones as one piece.
 */
export function ScaledBox({ baseWidth, baseHeight, children }: Props) {
  const [width, setWidth] = useState(baseWidth);
  const k = Math.min(1, width / baseWidth);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ alignSelf: 'stretch', height: baseHeight * k }}>
      <View style={{ width: baseWidth, height: baseHeight, transformOrigin: 'top left', transform: [{ scale: k }], alignSelf: 'center', marginLeft: k < 1 ? 0 : undefined }}>
        {children}
      </View>
    </View>
  );
}
