/**
 * Kazakh text for the mock catalog, by row id. In Supabase this becomes a
 * translations table (row id × lang); here it is overlaid on the Russian rows.
 * Reading texts, book chapters and their titles stay in Russian for now.
 */
import type { Achievement, Book, ChatMessage, Review, RoadmapStep, Skill, Task, ZhumbakCase } from './schema';

export const kkTasks: Record<string, Pick<Task, 'title' | 'subtitle' | 'meta'>> = {
  'task-reading': { title: 'Оқу', subtitle: 'Мағынаны ұста, бөлшектерді байқа', meta: '6 мин · 1 қысқа мәтін' },
  'task-find-error': { title: 'Қатені тап', subtitle: 'Бірден бәріне сене берме', meta: '4 мин · деректерді тексеру' },
  'task-compare': { title: 'Ақпаратты салыстыр', subtitle: 'Екі дереккөз. Бір шындық па?', meta: '5 мин · саған ұсынылады' },
  'task-zhumbak': { title: 'Жұмбақ', subtitle: 'Айғақтарды жинап, істі аш', meta: '5 мин · детективтік оқиға' },
};

export const kkSkills: Record<string, Pick<Skill, 'title' | 'description'>> = {
  main_idea: { title: 'Негізгісін түсінемін', description: 'Мәтіннің негізгі ойын тауып, өз сөзіңмен айтасың.' },
  details: { title: 'Бөлшектерді табамын', description: 'Қорытынды сүйенетін деректерді, күндер мен есімдерді байқайсың.' },
  inference: { title: 'Қорытынды жасаймын', description: 'Автор тура айтпаса да, себеп пен салдарды байланыстырасың.' },
  sources: { title: 'Дереккөздерді тексеремін', description: 'Дереккөздерді салыстырып, фактіні пікірден ажыратасың.' },
};

export const kkAchievements: Record<string, Pick<Achievement, 'title' | 'description'>> = {
  'ach-week': { title: 'Ырғақты апта', description: 'Қатарынан 7 күн мәтінмен' },
  'ach-first-review': { title: 'Алғашқы талдау', description: 'Листик жауабыңды тексерді' },
  'ach-shelf': { title: 'Өз сөрем', description: 'Офлайн үшін 3 материал жүкте' },
  'ach-detective': { title: 'Детектив', description: 'Жұмбақта 3 істі аш' },
  'ach-facts': { title: 'Фактілерді тексеремін', description: '10 қате тап' },
  'ach-month': { title: 'Ырғақты ай', description: 'Қатарынан 30 күн мәтінмен' },
};

/** Books keep their Russian titles (the text is Russian); kicker and meta are interface. */
export const kkBooks: Record<string, Pick<Book, 'kicker' | 'meta'>> = {
  'book-city': { kicker: 'oqy! · әңгімелер', meta: '6 әңгіме · 20 мин' },
  'book-depot': { kicker: 'oqy! · әңгімелер', meta: 'Әңгіме · 12 мин' },
  'book-winds': { kicker: 'oqy! · жазбалар', meta: '3 жазба · 9 мин' },
  'book-aul': { kicker: 'oqy! · әңгімелер', meta: '4 әңгіме · 15 мин' },
};

/** Step titles that are not chapter titles. */
export const kkSteps: Record<string, Pick<RoadmapStep, 'title'>> = {
  'step-4': { title: 'Жаңа тарау' },
  'step-7': { title: 'Маусым финалы' },
};

export const kkReviews: Record<string, Omit<Review, 'id' | 'score' | 'max_score' | 'next_task_id'>> = {
  'review-garden': {
    title: 'Ой дәл түсті!',
    for_what: 'Өткен жазбаша жауап үшін',
    strength: ['Мүк пен ылғалды дұрыс байланыстырдың.', 'Себеп мәтіннің өзінен табылды.'],
    gap: ['Қорытындыда нәтиже жоқ: енді гүлдерді', 'сирек суаруға болады.'],
    advice_title: 'Формуланы қолданып көр',
    advice: ['Себеп → мәтіндегі дерек → қорытынды.', 'Келесісі: «Ақпаратты салыстыр».'],
  },
};

export const kkCase: Pick<ZhumbakCase, 'question' | 'verdict_right' | 'verdict_wrong'> & {
  clues: Record<string, { title: string; text: string }>;
  suspects: Record<string, { sex: string; citizenship: string; testimony: string }>;
} = {
  question: 'Қолжазбаны кім алды?',
  clues: {
    c1: { title: 'Жоғалу', text: '15:00-де қолжазба жоғалды.' },
    c2: { title: 'Дымқыл іздер', text: 'Терезе жанында дымқыл іздер бар.' },
    c3: { title: 'Жаңбыр басталды', text: '14:50-де жаңбыр басталды.' },
  },
  suspects: {
    s1: { sex: 'ер', citizenship: 'ҚР', testimony: '«Мен 14:55-те келдім де, бірден терезені аштым».' },
    s2: { sex: 'әйел', citizenship: 'ҚР', testimony: '«Мен 14:40-та кеттім. Далада құрғақ еді».' },
    s3: { sex: 'әйел', citizenship: 'ҚР', testimony: '«Түстен кейін бірінші қабаттағы оқу залында отырдым».' },
  },
  verdict_right: 'Ера 14:55-те — жаңбыр басталғаннан кейін — келіп, терезені ашты. Терезе жанындағы дымқыл іздер уақытпен сәйкес келеді.',
  verdict_wrong: 'Уақытты салыстыр: жаңбыр 14:50-де басталды, ал терезе жанындағы іздер дымқыл. Жаңбырдан кейін терезе жанында кім болды?',
};

export const kkChatIntro: Record<string, Pick<ChatMessage, 'text'>> = {
  m1: { text: 'Сәлем! Мен Листикпін. «Сад на крыше» мәтінін талдайық.' },
  m2: { text: 'Сен себепті дұрыс таптың: мүк ылғалды ұстайды. Бұл мәтінде тура жазылған.' },
  m3: { text: 'Ал бұдан гүлдерге не шығады? Қорытындыны бір сөйлеммен аяқтап көр.' },
};

export const kkQuickReplies: Record<string, { label: string; answer: string }> = {
  q1: { label: 'Кеңес бер', answer: 'Мәтіннің соңына қара: гүлдерді не істеу сирек болды?' },
  q2: { label: 'Қорытынды мысалын көрсет', answer: 'Мысалы: «Мүк ылғалды ұстайды, сондықтан гүлдерді сирек суаруға болады». Себеп → дерек → қорытынды.' },
  q3: { label: 'Тағы түсіндір', answer: 'Қорытынды — қайталап айту емес. Мәтіннен фактіні алып, одан не шығатынын айтасың.' },
};

export const kkChatFallback = 'Жақсы ой! Оны растайтын мәтіндегі деректі тап — қорытынды дайын.';
