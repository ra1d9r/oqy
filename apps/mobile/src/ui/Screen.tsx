import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, screenPadding, spacing } from '../theme';

type Props = {
  topBar?: ReactNode;
  children: ReactNode;
  /** Screen background (Roadmap: sky-soft). */
  background?: string;
  /** Gap between blocks: Figma uses 16 on most screens, 12 on Reading and Review. */
  gap?: number;
  /** Pinned under the scroll, above the tab bar (Roadmap button). */
  footer?: ReactNode;
  /** Screens outside the tabs need the bottom safe area themselves. */
  standalone?: boolean;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
};

/** Status-bar safe area, top bar, scrolling content with 20 pt sides. */
export function Screen({ topBar, children, background = colors.bgSurface, gap = spacing.lg, footer, standalone, scroll = true, contentStyle }: Props) {
  const body = [{ paddingHorizontal: screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl, gap }, contentStyle];
  return (
    <SafeAreaView edges={standalone ? ['top', 'bottom'] : ['top']} style={{ flex: 1, backgroundColor: background }}>
      {topBar}
      {scroll ? (
        <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}
