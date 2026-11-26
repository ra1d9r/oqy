import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import type { Lang } from '@orleu/core';
import { translate } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { Icon } from '../src/ui/Icon';
import { Button, Gap, Header, Loading, Row, Screen, Tile, Txt, colors, space } from '../src/ui/kit';

const GRADES = [7, 8, 9] as const;
type Grade = (typeof GRADES)[number];

/**
 * Language and grade, the two settings content depends on. «Дальше»
 * registers the student on the device (no network needed): the level check
 * on the next screen already writes answers to the log.
 */
export default function Setup() {
  const { ready, user, register } = useApp();
  const [lang, setLang] = useState<Lang>('ru');
  const [grade, setGrade] = useState<Grade | null>(null);
  if (!ready) return <Loading />;
  if (user) return <Redirect href="/" />;
  const t = (key: Parameters<typeof translate>[1]) => translate(lang, key);

  const next = async () => {
    if (!grade) return;
    await register({ name: null, grade, lang });
    router.replace('/diagnostic');
  };

  return (
    <Screen
      header={<Header title={t('v2.setup.step')} onBack={() => router.back()} />}
      footer={<Button title={t('common.next')} disabled={!grade} onPress={next} />}
    >
      <Txt v="d2" header>
        {t('v2.setup.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.setup.body')}</Txt>

      <Gap size={space.xxl} />
      <Txt v="kicker">{t('v2.setup.lang')}</Txt>
      <Gap size={space.sm} />
      <Row gap={space.md}>
        {(['ru', 'kk'] as const).map((l) => (
          <Tile key={l} tint={lang === l ? 'sun' : 'white'} style={{ flex: 1, padding: 14 }} onPress={() => setLang(l)} label={translate(l, `lang.${l}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt v="label">{translate(l, `lang.${l}`)}</Txt>
              {lang === l && (
                <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" size={14} strokeWidth={2.6} color={colors.surface} />
                </View>
              )}
            </Row>
            <Txt v="caption" color={colors.ink2} style={{ marginTop: space.sm }}>
              {translate(l, 'v2.setup.langNote')}
            </Txt>
          </Tile>
        ))}
      </Row>

      <Gap size={space.xxl} />
      <Txt v="kicker">{t('v2.setup.grade')}</Txt>
      <Gap size={space.sm} />
      <Row gap={space.md}>
        {GRADES.map((g) => (
          <Tile key={g} tint={grade === g ? 'sun' : 'white'} style={{ flex: 1, paddingVertical: 14, alignItems: 'center' }} onPress={() => setGrade(g)} label={`${g}`}>
            <Txt v="num">{g}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.setup.gradeUnit')}
            </Txt>
          </Tile>
        ))}
      </Row>
      <Gap size={space.lg} />
      <Txt v="caption">{t('v2.setup.later')}</Txt>
    </Screen>
  );
}
