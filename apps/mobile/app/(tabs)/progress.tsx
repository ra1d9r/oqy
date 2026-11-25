import { SKILLS } from '../../src/content/bundled';
import { aiReviews } from '../../src/logic/session';
import { useApp } from '../../src/state/AppState';
import { ReviewItem } from '../../src/ui/cards';
import { Body, Card, CardHeader, Gap, Title } from '../../src/ui/kit';
import { SkillRow } from '../../src/ui/SkillRow';
import { TabScreen } from '../../src/ui/TabScreen';

const HISTORY_LIMIT = 30;

/** Progress: every skill with how sure we are, and the history of AI reviews. */
export default function Progress() {
  const { profile, log, reviews, t, lang } = useApp();
  const history = aiReviews(log, reviews, HISTORY_LIMIT);

  return (
    <TabScreen>
      <Title>{t('tabs.progress')}</Title>
      <Gap size={8} />
      <Card>
        <CardHeader icon="chart" title={t('profile.skills')} />
        {SKILLS.map((skill) => {
          const state = profile?.skills.find((s) => s.skillId === skill.id);
          return state ? <SkillRow key={skill.id} skill={skill} state={state} lang={lang} /> : null;
        })}
        <Body muted>{t('profile.note')}</Body>
      </Card>

      <Card>
        <CardHeader icon="sparkles" title={t('progress.historyTitle')} />
        {history.length === 0 && <Body muted>{t('progress.historyEmpty')}</Body>}
        {history.map((r) => (
          <ReviewItem key={r.entryId} review={r} />
        ))}
      </Card>
    </TabScreen>
  );
}
