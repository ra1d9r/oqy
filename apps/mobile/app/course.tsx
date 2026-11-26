import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { courseView } from '../src/logic/course';
import { useApp } from '../src/state/AppState';
import { Icon } from '../src/ui/Icon';
import { Box, Button, Gap, Header, Loading, ProgressBar, Row, Screen, Tile, Txt, TypeTag, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';

/**
 * The offline course of the day (stage 5): download it while there is
 * network, solve the blocks without it, hand it in («Сдать»). The answers
 * leave as one file as soon as the network is back; the screen shows what
 * waits in the queue and what is already checked.
 */
export default function CourseScreen() {
  const { ready, user, courseFile, reviews, t, downloadCourse, handInCourse } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;

  const download = async () => {
    setBusy(true);
    setError(null);
    const out = await downloadCourse();
    setBusy(false);
    if (out.status === 'offline') setError(t('v2.course.offlineError'));
    else if (out.status === 'error') setError(t('v2.course.error'));
  };

  const header = <Header title={t('v2.course.title')} onBack={goBack} />;
  const file = courseFile;
  if (!file) {
    return (
      <Screen header={header} padTop={0} footer={<Button title={t('v2.course.download')} onPress={download} disabled={busy} />}>
        <Txt v="small">{t('v2.course.intro')}</Txt>
        {error && (
          <>
            <Gap size={space.md} />
            <Box tint="sun">
              <Txt v="small" color={colors.ink}>
                {error}
              </Txt>
            </Box>
          </>
        )}
      </Screen>
    );
  }

  const view = courseView(file, reviews);
  const status = file.status === 'open' ? t('v2.course.downloaded') : file.status === 'queued' ? t('v2.course.queued') : t('v2.course.sent');
  const footer =
    file.status === 'open' ? (
      <Button title={t('v2.course.handIn')} onPress={() => void handInCourse()} disabled={view.answered === 0} />
    ) : file.status === 'sent' ? (
      <Button kind="secondary" title={t('v2.course.downloadNew')} onPress={download} disabled={busy} />
    ) : undefined;

  return (
    <Screen header={header} padTop={0} footer={footer}>
      <Box tint={file.status === 'sent' ? 'white' : 'sky'} style={{ padding: 16 }}>
        <Row gap={8}>
          <Icon name={file.status === 'sent' ? 'check' : 'book'} size={18} strokeWidth={2.2} color={colors.ink} />
          <Txt v="label">{status}</Txt>
        </Row>
        <Txt v="small" style={{ marginTop: 6 }}>
          {t('v2.course.answered', { n: view.answered, total: view.total })}
        </Txt>
        <View style={{ marginTop: space.sm }}>
          <ProgressBar value={view.total ? (view.answered / view.total) * 100 : 0} color={colors.blue} />
        </View>
        {file.status === 'queued' && (
          <Txt v="small" style={{ marginTop: space.sm }}>
            {t('v2.course.queuedBody', { n: file.entries.length })}
          </Txt>
        )}
        {file.status === 'sent' && (
          <>
            <Txt v="small" style={{ marginTop: space.sm }}>
              {t('v2.course.correct', { n: view.correct, total: file.entries.length - view.open })}
            </Txt>
            {view.open > 0 && <Txt v="small">{t('v2.course.checked', { n: view.checked, total: view.open })}</Txt>}
          </>
        )}
        {file.status === 'open' && (
          <Txt v="caption" style={{ marginTop: space.sm }}>
            {t('v2.course.handInNote')}
          </Txt>
        )}
      </Box>
      {error && (
        <Txt v="small" color={colors.ink} style={{ marginTop: space.sm }}>
          {error}
        </Txt>
      )}
      <Gap size={space.lg} />
      {view.blocks.map(({ block, answered, total, done }) => (
        <View key={block.id} style={{ marginBottom: space.md }}>
          <Tile
            tint={done || file.status !== 'open' ? 'white' : block.module === 'math' ? 'sky' : 'sun'}
            flat={done || file.status !== 'open'}
            style={{ padding: 14 }}
            label={block.title}
            onPress={() => (file.status === 'open' && !done ? router.push({ pathname: '/session', params: { mode: 'course', block: block.id } }) : undefined)}
          >
            <Row gap={6}>
              <TypeTag label={t(block.module === 'math' ? 'v2.subject.math' : 'v2.subject.read')} />
              <Txt v="kicker" color={colors.ink}>
                {t(block.kind === 'review' ? 'v2.practice.review' : block.kind === 'topic' ? 'v2.practice.topic' : block.kind === 'step' ? 'v2.course.step' : 'v2.zh.title')}
              </Txt>
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
              <Txt v="label" style={{ flex: 1 }} numberOfLines={2}>
                {block.title}
              </Txt>
              <Txt v="caption">{done ? '✓' : `${answered}/${total}`}</Txt>
            </Row>
          </Tile>
        </View>
      ))}
    </Screen>
  );
}
