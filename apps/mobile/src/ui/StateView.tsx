import { ActivityIndicator, View } from 'react-native';
import { colors, spacing } from '../theme';
import { Button } from './Button';
import { Card } from './Card';
import { Mascot } from './illustrations';
import { Txt } from './Txt';
import { useT } from './useT';

export type StateKind = 'empty' | 'loading' | 'error' | 'offline';

const tones = { loading: 'white', empty: 'sun', error: 'peach', offline: 'sky' } as const;

type Props = {
  kind: StateKind;
  title?: string;
  text?: string;
  action?: { title: string; onPress: () => void };
};

/** One look for loading, empty, error and no-network, on every list and screen. */
export function StateView({ kind, title, text, action }: Props) {
  const t = useT();
  const d = { tone: tones[kind], title: t(`ui.state.${kind}.title`), text: t(`ui.state.${kind}.text`) };
  return (
    <Card tone={d.tone} style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
      {kind === 'loading' ? (
        <View style={{ height: 84, justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={colors.textPrimary} accessibilityLabel={t('ui.a11y.loading')} />
        </View>
      ) : (
        <Mascot mood={kind === 'empty' ? 'happy' : 'thinking'} width={64} />
      )}
      <View style={{ gap: spacing.xs, alignItems: 'center' }} accessibilityLiveRegion="polite">
        <Txt variant="displayM" align="center" accessibilityRole="header">
          {title ?? d.title}
        </Txt>
        <Txt variant="bodyM" align="center" color={colors.textSecondary}>
          {text ?? d.text}
        </Txt>
      </View>
      {action ? <Button title={action.title} onPress={action.onPress} variant="secondary" /> : null}
    </Card>
  );
}
