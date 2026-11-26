import type { TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet } from 'react-native';
import { colors, radius, spacing, stroke } from '../theme';
import { FigmaSvg } from './FigmaSvg';
import type { FigmaSvgName } from './figmaSvgs';
import { Txt } from './Txt';
import { useT } from './useT';
import type { MessageKey } from '../i18n';

/**
 * «Навигация / …»: 78 pt bar, 2.5 top line, 4 items; the active one sits on a
 * lavender pill. The shelf tab uses the warm background, as in Figma 07.
 *
 * The bar itself is written in app/(tabs)/_layout.tsx: expo-router/ui `Tabs`
 * finds `TabList` / `TabTrigger` only among its own JSX children.
 */
export const TABS = [
  { name: 'home', href: '/home', icon: 'iconHome', label: 'ui.nav.home' },
  { name: 'practice', href: '/practice', icon: 'iconPractice', label: 'ui.nav.practice' },
  { name: 'library', href: '/library', icon: 'iconLibrary', label: 'ui.nav.library' },
  { name: 'profile', href: '/profile', icon: 'iconProfile', label: 'ui.nav.profile' },
] as const satisfies readonly { name: string; href: string; icon: FigmaSvgName; label: MessageKey }[];

type NavItemProps = TabTriggerSlotProps & { icon: FigmaSvgName; label: MessageKey };

/** Gets its press handlers and focus from TabTrigger. */
export function NavItem({ icon, label: labelKey, isFocused, href: _href, ref: _ref, ...rest }: NavItemProps) {
  const t = useT();
  const label = t(labelKey);
  return (
    <Pressable
      {...rest}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      aria-selected={!!isFocused}
      style={({ pressed }) => [navStyles.item, isFocused ? navStyles.active : null, pressed ? { opacity: 0.7 } : null]}
    >
      <FigmaSvg name={icon} />
      <Txt variant="caption">{label}</Txt>
    </Pressable>
  );
}

export const navStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.md,
    borderTopWidth: stroke,
    borderTopColor: colors.borderStrong,
  },
  item: {
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.md,
  },
  active: { backgroundColor: colors.lavender },
});
