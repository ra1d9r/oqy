import { spacing } from '../src/theme';
import { Screen } from '../src/ui/Screen';
import { StateView } from '../src/ui/StateView';
import { TopBar } from '../src/ui/TopBar';
import { Txt } from '../src/ui/Txt';
import { useT } from '../src/ui/useT';

/** All four list states on one page, for review (opened from the settings). */
export default function States() {
  const t = useT();
  return (
    <Screen standalone gap={spacing.lg} topBar={<TopBar left="back" title={t('ui.states.kicker')} />}>
      <Txt variant="bodyM">{t('ui.states.text')}</Txt>
      <StateView kind="loading" />
      <StateView kind="empty" />
      <StateView kind="error" action={{ title: t('ui.common.retry'), onPress: () => undefined }} />
      <StateView kind="offline" action={{ title: t('ui.states.openDownloaded'), onPress: () => undefined }} />
    </Screen>
  );
}
