import { ActivityIndicator, View } from 'react-native';
import { colors, spacing } from '../theme';
import { Button } from './Button';
import { Card } from './Card';
import { Mascot } from './illustrations';
import { Txt } from './Txt';

export type StateKind = 'empty' | 'loading' | 'error' | 'offline';

const defaults: Record<StateKind, { title: string; text: string; tone: 'white' | 'sky' | 'peach' | 'sun' }> = {
  loading: { title: 'Листаю страницы…', text: 'Секунду, всё почти готово.', tone: 'white' },
  empty: { title: 'Пока пусто', text: 'Здесь появится то, что ты добавишь.', tone: 'sun' },
  error: { title: 'Что-то пошло не так', text: 'Это не твоя ошибка. Попробуй ещё раз.', tone: 'peach' },
  offline: { title: 'Нужна сеть', text: 'Ты офлайн. Скачанные материалы открываются и без интернета.', tone: 'sky' },
};

type Props = {
  kind: StateKind;
  title?: string;
  text?: string;
  action?: { title: string; onPress: () => void };
};

/** One look for loading, empty, error and no-network, on every list and screen. */
export function StateView({ kind, title, text, action }: Props) {
  const d = defaults[kind];
  return (
    <Card tone={d.tone} style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
      {kind === 'loading' ? (
        <View style={{ height: 84, justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={colors.textPrimary} accessibilityLabel="Загрузка" />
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
