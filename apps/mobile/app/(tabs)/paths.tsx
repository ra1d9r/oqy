import { useApp } from '../../src/state/AppState';
import { Gap, Notice, Screen, Txt, space } from '../../src/ui/kit';

/** Routes: chapters and steps of reading and maths. Built in stage 1c on top of the packs. */
export default function Paths() {
  const { t } = useApp();
  return (
    <Screen padTop={space.md}>
      <Txt v="d1" header>
        {t('v2.tab.paths')}
      </Txt>
      <Gap size={space.lg} />
      <Notice text={t('v2.paths.soon')} />
    </Screen>
  );
}
