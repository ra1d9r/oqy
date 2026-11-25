import { router } from 'expo-router';
import { SKILLS } from '../../src/content/bundled';
import { aiReviews, isMeasured, weakestSkills } from '../../src/logic/session';
import { studentStats } from '../../src/logic/stats';
import { useApp } from '../../src/state/AppState';
import { LessonCard, ReviewItem, SyncCard } from '../../src/ui/cards';
import { Body, Button, Card, CardHeader, Gap, Title } from '../../src/ui/kit';
import { SkillRow } from '../../src/ui/SkillRow';
import { StreakBar } from '../../src/ui/streak';
import { TabScreen } from '../../src/ui/TabScreen';

/** Panel: the streak, today's pack, weak skills, the latest AI review, sync. */
export default function Panel() {
  const { user, profile, pack, log, reviews, t, lang } = useApp();
  const weak = profile ? weakestSkills(profile, SKILLS, 3).filter((w) => isMeasured(w.state)) : [];
  const [latest] = aiReviews(log, reviews, 1);

  return (
    <TabScreen>
      <Title>{t('today.greeting', { name: user?.name ?? '' })}</Title>
      <Gap size={8} />
      <StreakBar streak={studentStats(log, reviews, pack).streak} />
      <LessonCard />

      <Card>
        <CardHeader icon="target" title={t('today.weakTitle')} />
        {weak.map(({ skill, state }) => (
          <SkillRow key={skill.id} skill={skill} state={state} lang={lang} />
        ))}
        {weak.length === 0 && <Body muted>{t('panel.weakEmpty')}</Body>}
      </Card>

      {latest && (
        <Card>
          <CardHeader icon="sparkles" title={t('today.reviewsTitle')} />
          <ReviewItem key={latest.entryId} review={latest} expanded />
          <Button kind="ghost" title={t('panel.allReviews')} onPress={() => router.navigate('/progress')} />
        </Card>
      )}

      <SyncCard />
    </TabScreen>
  );
}
