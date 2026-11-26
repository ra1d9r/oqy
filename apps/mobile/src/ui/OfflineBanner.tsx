import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '../data/store';
import { spacing } from '../theme';
import { Card } from './Card';
import { Txt } from './Txt';

/**
 * «Офлайн-статус» (Figma 01). Offline: the Figma text. Online it says the
 * same downloads are ready, so the block keeps its place on Home.
 */
export function OfflineBanner() {
  const { online, downloads } = useStore();
  const router = useRouter();
  const text = online ? `Загружено: ${downloads.length}. Доступно и без сети.` : 'Ты офлайн. Загруженное доступно.';
  return (
    <Card
      corner="md"
      raised={false}
      padding={spacing.md}
      onPress={() => router.navigate('/library/downloads')}
      label={`${text} Открыть загрузки`}
      role="link"
      style={{ minHeight: 50 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} accessibilityLiveRegion="polite">
        <Txt variant="displayM">↓</Txt>
        <Txt variant="labelM" style={{ flex: 1 }}>
          {text}
        </Txt>
      </View>
    </Card>
  );
}
