import { spacing } from '../src/theme';
import { Screen } from '../src/ui/Screen';
import { StateView } from '../src/ui/StateView';
import { TopBar } from '../src/ui/TopBar';
import { Txt } from '../src/ui/Txt';

/** All four list states on one page, for review (opened from the settings). */
export default function States() {
  return (
    <Screen standalone gap={spacing.lg} topBar={<TopBar left="back" title="Состояния экранов" />}>
      <Txt variant="bodyM">Так выглядят списки и экраны, когда данных нет, они грузятся, случилась ошибка или пропала сеть.</Txt>
      <StateView kind="loading" />
      <StateView kind="empty" />
      <StateView kind="error" action={{ title: 'Повторить', onPress: () => undefined }} />
      <StateView kind="offline" action={{ title: 'Открыть скачанное', onPress: () => undefined }} />
    </Screen>
  );
}
