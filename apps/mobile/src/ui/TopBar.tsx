import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { colors, spacing } from '../theme';
import { FigmaSvg } from './FigmaSvg';
import type { FigmaSvgName } from './figmaSvgs';
import { Avatar } from './illustrations';
import { Tappable } from './Tappable';
import { Txt } from './Txt';
import { useT } from './useT';

type Right =
  | { kind: 'avatar'; href?: Href; label?: string }
  | { kind: 'icon'; icon: FigmaSvgName; label: string; href?: Href; onPress?: () => void }
  | { kind: 'none' };

type Props = {
  /** Kicker text, shown in caps. */
  title: string;
  /** brand: «oqy!» wordmark on the left. back: a back arrow instead. */
  left?: 'brand' | 'back';
  right?: Right;
  onBack?: () => void;
  /** Roadmap: white bar with a 2 pt line under it. */
  divider?: boolean;
};

/** «Верхняя панель»: 52 pt, side padding 20, gap 12. */
export function TopBar({ title, left = 'brand', right = { kind: 'none' }, onBack, divider }: Props) {
  const router = useRouter();
  const t = useT();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/home')));

  return (
    <View
      style={{
        height: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.xl,
        backgroundColor: divider ? colors.bgSurface : undefined,
        borderBottomWidth: divider ? 2 : 0,
        borderBottomColor: colors.borderStrong,
      }}
    >
      {left === 'back' ? (
        <Tappable label={t('ui.a11y.back')} onPress={back} style={{ marginLeft: -10, alignItems: 'center', justifyContent: 'center' }}>
          <FigmaSvg name="iconBack" />
        </Tappable>
      ) : (
        <Txt variant="wordmark" accessibilityRole="header" accessibilityLabel="oqy!">
          oqy!
        </Txt>
      )}
      <Txt variant="kicker" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Txt>
      {right.kind === 'avatar' ? (
        <Tappable label={right.label ?? t('ui.a11y.myProfile')} role="link" onPress={() => router.navigate(right.href ?? '/profile')} style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Avatar size={44} />
        </Tappable>
      ) : null}
      {right.kind === 'icon' ? (
        <Tappable
          label={right.label}
          onPress={right.onPress ?? (() => right.href && router.navigate(right.href))}
          style={{ marginRight: -11, alignItems: 'center', justifyContent: 'center' }}
        >
          <FigmaSvg name={right.icon} />
        </Tappable>
      ) : null}
    </View>
  );
}
