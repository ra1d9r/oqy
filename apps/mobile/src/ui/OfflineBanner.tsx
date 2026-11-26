import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '../data/store';
import { spacing } from '../theme';
import { Card } from './Card';
import { Txt } from './Txt';
import { useT } from './useT';

/**
 * «Офлайн-статус» (Figma 01). Offline: the Figma text. Online it says the
 * same downloads are ready, so the block keeps its place on Home.
 */
export function OfflineBanner() {
  const { online, downloads } = useStore();
  const router = useRouter();
  const t = useT();
  const text = online ? t('ui.offline.online', { n: downloads.length }) : t('ui.offline.offline');
  return (
    <Card
      corner="md"
      raised={false}
      padding={spacing.md}
      onPress={() => router.navigate('/library/downloads')}
      label={`${text} ${t('ui.offline.open')}`}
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
