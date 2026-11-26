/**
 * Mock rows, shaped like the future Supabase tables (see schema.ts).
 * Texts marked «Figma» are copied verbatim from the design; the rest is
 * written for the mock in the same tone.
 */
import type {
  Achievement,
  Book,
  ChatMessage,
  Profile,
  Review,
  RoadmapStep,
  Skill,
  SkillProgress,
  Task,
  TaskItem,
  ZhumbakCase,
} from './schema';

export const MOCK_USER_ID = '00000000-0000-4000-8000-000000000001';

export const profile: Profile = {
  id: MOCK_USER_ID,
  display_name: 'Амина', // Figma
  motto: 'Читаю. Замечаю. Думаю.', // Figma
  email: null,
  language: 'ru',
  font_scale: 1,
  notifications_enabled: true,
  streak_days: 7, // Figma
  texts_read: 12, // Figma
  comprehension_percent: 86, // Figma
  joined_at: '2026-11-01T09:00:00+05:00',
  is_guest: false,
};

export const skills: Skill[] = [
  { id: 'main_idea', title: 'Понимаю главное', color: 'accentMint', description: 'Находишь главную мысль текста и пересказываешь её своими словами.' },
  { id: 'details', title: 'Нахожу детали', color: 'accentSun', description: 'Замечаешь факты, даты и имена, на которых держится вывод.' },
  { id: 'inference', title: 'Делаю выводы', color: 'accentSky', description: 'Связываешь причину и следствие, даже если автор не говорит прямо.' },
  { id: 'sources', title: 'Проверяю источники', color: 'brandPrimary', description: 'Сравниваешь источники и отличаешь факт от мнения.' },
];

export const skillProgress: SkillProgress[] = [
  { user_id: MOCK_USER_ID, skill_id: 'main_idea', percent: 86, weekly: [61, 68, 74, 79, 86] },
  { user_id: MOCK_USER_ID, skill_id: 'details', percent: 74, weekly: [52, 58, 63, 70, 74] },
  { user_id: MOCK_USER_ID, skill_id: 'inference', percent: 62, weekly: [40, 44, 51, 57, 62] },
  { user_id: MOCK_USER_ID, skill_id: 'sources', percent: 58, weekly: [35, 41, 47, 50, 58] },
];

export const tasks: Task[] = [
  { id: 'task-reading', kind: 'reading', title: 'Чтение', subtitle: 'Лови смысл, замечай детали', meta: '6 мин · 1 короткий текст', minutes: 6, recommended: false, skill_id: 'main_idea' },
  { id: 'task-find-error', kind: 'find_error', title: 'Найди ошибку', subtitle: 'Не верь всему с первого взгляда', meta: '4 мин · проверка фактов', minutes: 4, recommended: false, skill_id: 'details' },
  { id: 'task-compare', kind: 'compare', title: 'Сравни информацию', subtitle: 'Два источника. Одна правда?', meta: '5 мин · рекомендовано тебе', minutes: 5, recommended: true, skill_id: 'sources' },
  { id: 'task-zhumbak', kind: 'zhumbak', title: 'Жұмбақ', subtitle: 'Собери улики и раскрой дело', meta: '5 мин · детективная история', minutes: 5, recommended: false, skill_id: 'inference' },
];

const opts = (a: string, b: string, c: string) => [
  { id: 'a', label: 'А', text: a },
  { id: 'b', label: 'Б', text: b },
  { id: 'c', label: 'В', text: c },
];

export const taskItems: TaskItem[] = [
  {
    id: 'item-bus',
    task_id: 'task-reading',
    position: 1,
    total: 5,
    kicker: 'Городские истории',
    progress_label: 'Читаем и делаем вывод',
    text_title: 'Автобус в восемь',
    text_body: ['Утренний автобус в аул ходит в восемь.', 'Зимой дорогу заметает, и водитель выезжает на десять минут раньше.'],
    sources: null,
    question: 'Почему зимой автобус выезжает раньше?',
    hint: 'Выбери один ответ, опираясь на текст.',
    options: opts('Водитель любит приезжать заранее', 'Из-за снега дорога занимает больше времени', 'Зимой меняется расписание всех автобусов'),
    correct_option_id: 'b',
    review_id: 'review-template',
  },
  {
    // Figma 03 · Чтение
    id: 'item-garden',
    task_id: 'task-reading',
    position: 2,
    total: 5,
    kicker: 'Городские истории',
    progress_label: 'Читаем и делаем вывод',
    text_title: 'Сад на крыше',
    text_body: ['На крыше школы посадили цветы. Летом почва быстро высыхала.', 'Ребята добавили мох. Он удерживал влагу, и цветы стали поливать реже.'],
    sources: null,
    question: 'Почему добавили мох?',
    hint: 'Выбери один ответ, опираясь на текст.',
    options: opts('Чтобы сад стал ярче', 'Чтобы влага дольше оставалась в почве', 'Чтобы заменить все цветы'),
    correct_option_id: 'b',
    review_id: 'review-garden',
  },
  {
    id: 'item-library',
    task_id: 'task-reading',
    position: 3,
    total: 5,
    kicker: 'Школьные истории',
    progress_label: 'Читаем и делаем вывод',
    text_title: 'Библиотечный час',
    text_body: ['По пятницам в библиотеке тихо: все читают двадцать минут.', 'Потом каждый рассказывает одну мысль из своей книги.'],
    sources: null,
    question: 'Что делают ребята после чтения?',
    hint: 'Выбери один ответ, опираясь на текст.',
    options: opts('Пишут диктант', 'Сразу идут домой', 'Делятся одной мыслью из книги'),
    correct_option_id: 'c',
    review_id: 'review-template',
  },
  {
    id: 'item-wind',
    task_id: 'task-reading',
    position: 4,
    total: 5,
    kicker: 'Степные заметки',
    progress_label: 'Читаем и делаем вывод',
    text_title: 'Ветер на холме',
    text_body: ['Метеостанцию поставили на холме за аулом.', 'Там ветер сильнее, и приборы точнее показывают его скорость.'],
    sources: null,
    question: 'Почему станцию поставили на холме?',
    hint: 'Выбери один ответ, опираясь на текст.',
    options: opts('Там приборы точнее измеряют ветер', 'Оттуда красивый вид', 'Холм ближе к школе'),
    correct_option_id: 'a',
    review_id: 'review-template',
  },
  {
    id: 'item-bread',
    task_id: 'task-reading',
    position: 5,
    total: 5,
    kicker: 'Домашние истории',
    progress_label: 'Читаем и делаем вывод',
    text_title: 'Хлеб к ужину',
    text_body: ['Айгерим испекла хлеб по бабушкиному рецепту.', 'Тесто подходило два часа, поэтому ужин начали позже обычного.'],
    sources: null,
    question: 'Почему ужин начали позже?',
    hint: 'Выбери один ответ, опираясь на текст.',
    options: opts('Бабушка опоздала', 'Тесто долго подходило', 'Айгерим забыла рецепт'),
    correct_option_id: 'b',
    review_id: 'review-template',
  },
  {
    id: 'item-fair',
    task_id: 'task-find-error',
    position: 1,
    total: 2,
    kicker: 'Объявление',
    progress_label: 'Сверяем факты',
    text_title: 'Школьная ярмарка',
    text_body: ['Ярмарка пройдёт в субботу, 14 декабря, с 10:00 до 13:00 в спортзале.', 'Вход свободный. Все деньги пойдут на новые книги для библиотеки.'],
    sources: null,
    question: 'Какое утверждение неверно?',
    hint: 'Сравни каждое утверждение с объявлением.',
    options: opts('Ярмарка будет в субботу', 'Вход на ярмарку платный', 'Деньги потратят на книги'),
    correct_option_id: 'b',
    review_id: 'review-template',
  },
  {
    id: 'item-museum',
    task_id: 'task-find-error',
    position: 2,
    total: 2,
    kicker: 'Заметка в газете',
    progress_label: 'Сверяем факты',
    text_title: 'Экскурсия в музей',
    text_body: ['В среду 7 «Б» класс ездил в краеведческий музей.', 'Ребята увидели юрту XIX века и старинные домбры. Экскурсия длилась час.'],
    sources: null,
    question: 'Какое утверждение неверно?',
    hint: 'Сравни каждое утверждение с заметкой.',
    options: opts('Экскурсия была в среду', 'В музее показывали юрту', 'Экскурсия длилась три часа'),
    correct_option_id: 'c',
    review_id: 'review-template',
  },
  {
    id: 'item-breakfast',
    task_id: 'task-compare',
    position: 1,
    total: 2,
    kicker: 'Два источника',
    progress_label: 'Сравниваем источники',
    text_title: 'Сладкий завтрак',
    text_body: [],
    sources: [
      { id: 's1', label: 'А', title: 'Блог «Здоровый класс»', body: 'Учёные доказали: кто ест шоколад перед уроком, тот всегда получает пятёрки!' },
      { id: 's2', label: 'Б', title: 'Сайт городской поликлиники', body: 'Сладкое даёт быструю энергию, но через час она падает. Для учёбы лучше завтрак с кашей и фруктами.' },
    ],
    question: 'Где правда?',
    hint: 'Подумай, кто автор и чем он подкрепляет слова.',
    options: opts('В блоге: шоколад помогает учиться', 'На сайте поликлиники: важен полноценный завтрак', 'Оба источника говорят одно и то же'),
    correct_option_id: 'b',
    review_id: 'review-template',
  },
  {
    id: 'item-blizzard',
    task_id: 'task-compare',
    position: 2,
    total: 2,
    kicker: 'Два источника',
    progress_label: 'Сравниваем источники',
    text_title: 'Буран завтра?',
    text_body: [],
    sources: [
      { id: 's1', label: 'А', title: 'Сообщение в чате', body: '«Завтра школу закроют из-за бурана! Перешли всем!»' },
      { id: 's2', label: 'Б', title: 'Сайт акимата района', body: 'Занятия 12 декабря проходят в обычном режиме. Прогноз: снег, ветер до 12 м/с.' },
    ],
    question: 'Где правда?',
    hint: 'Официальный источник или пересланное сообщение?',
    options: opts('В чате: там написали первыми', 'На сайте акимата: это официальный источник', 'Нигде: надо подождать до утра'),
    correct_option_id: 'b',
    review_id: 'review-template',
  },
];

/** Figma 05 · Разбор ответа. */
export const reviews: Review[] = [
  {
    id: 'review-garden',
    title: 'Мысль на месте!',
    score: 8,
    max_score: 10,
    for_what: 'За прошлый письменный ответ',
    strength: ['Ты верно связала мох и влагу.', 'Причина найдена прямо в тексте.'],
    gap: ['В выводе нет результата: цветы', 'теперь можно поливать реже.'],
    advice_title: 'Попробуй формулу',
    advice: ['Причина → деталь из текста → вывод.', 'Дальше: «Сравни информацию».'],
    next_task_id: 'task-compare',
  },
];

export const zhumbakCase: ZhumbakCase = {
  id: 'case-07',
  number: '07', // Figma
  title: 'Жұмбақ', // Figma
  question: 'Кто взял рукопись?', // Figma
  minutes: 5,
  // Figma, page «Design System», 08 · Жұмбақ — Улики
  clues: [
    { id: 'c1', n: 1, title: 'Исчезновение', text: 'В 15:00 рукопись исчезла.', locked: true },
    { id: 'c2', n: 2, title: 'Мокрые следы', text: 'У окна — мокрые следы.', locked: true },
    { id: 'c3', n: 3, title: 'Начало дождя', text: 'В 14:50 начался дождь.', locked: false },
  ],
  // Names: Figma 04. Testimonies of Ера and Дана: Figma «Design System» 09 (there the boy is Тимур).
  suspects: [
    { id: 's1', name: 'Ера', sex: 'м', citizenship: 'РК', testimony: '«Я пришёл в 14:55 и сразу открыл окно».' },
    { id: 's2', name: 'Дана', sex: 'ж', citizenship: 'РК', testimony: '«Я ушла в 14:40. На улице было сухо».' },
    { id: 's3', name: 'Мариям', sex: 'ж', citizenship: 'РК', testimony: '«С обеда я сидела в читальном зале на первом этаже».' },
  ],
  culprit_id: 's1',
  verdict_right: 'Ера пришёл в 14:55 — уже после начала дождя — и открыл окно. Мокрые следы у окна совпадают по времени.',
  verdict_wrong: 'Сверь время: дождь начался в 14:50, а следы у окна мокрые. Кто был у окна после дождя?',
};

export const books: Book[] = [
  {
    id: 'book-city',
    title: 'Город наизнанку', // Figma
    kicker: 'oqy! · истории',
    meta: '6 историй · 20 мин', // Figma
    tone: 'peach',
    cover: 'reading',
    size_mb: 3.6,
    chapters: [
      {
        id: 'ch-garden',
        title: 'Сад на крыше',
        paragraphs: [
          'На крыше школы посадили цветы. Летом почва быстро высыхала.',
          'Ребята добавили мох. Он удерживал влагу, и цветы стали поливать реже.',
          'Весной на крыше появились пчёлы. Учитель биологии принёс лупу, и седьмой класс два урока подряд считал, сколько цветов они облетают за минуту.',
          'К осени сад стал общим делом: младшие поливали, старшие вели дневник погоды. В дневнике заметили простую вещь: в дождливые недели мох темнел, а в жаркие — светлел.',
          'Так у сада появилась своя примета. Если мох посветлел — пора за лейкой.',
        ],
      },
      {
        id: 'ch-bus',
        title: 'Автобус в восемь',
        paragraphs: [
          'Утренний автобус в аул ходит в восемь. Зимой дорогу заметает, и водитель выезжает на десять минут раньше.',
          'Пассажиры знают его по имени — Серик-ага. Он никогда не уезжает, если видит, что кто-то бежит с портфелем через поле.',
          'Однажды в буран автобус встал. Серик-ага включил печку, раздал всем чай из термоса и сказал: «Подождём. Дорога сама не убежит».',
        ],
      },
    ],
  },
  {
    id: 'book-depot',
    title: 'Тайна старого депо', // Figma
    kicker: 'oqy! · истории',
    meta: 'Рассказ · 12 мин', // Figma
    tone: 'mint',
    cover: 'detective',
    size_mb: 2.9,
    chapters: [
      {
        id: 'ch-whistle',
        title: 'Свисток в тумане',
        paragraphs: [
          'Старое депо на краю города закрыли десять лет назад. Но каждую пятницу в шесть вечера оттуда доносился свисток.',
          'Арман записал время в блокнот три недели подряд: 18:02, 18:01, 18:03. Кто-то приходил туда почти по расписанию.',
          'В четвёртую пятницу он взял с собой фонарик и сестру Дину. Туман лёг так низко, что рельсы терялись в двух шагах.',
        ],
      },
      {
        id: 'ch-tracks',
        title: 'Следы на рельсах',
        paragraphs: [
          'У ворот депо Дина присела: на ржавом рельсе блестела свежая полоса. Здесь недавно что-то катили.',
          '«Тележка?» — спросил Арман. Дина покачала головой: «Колёса тележки оставили бы две полосы. Здесь одна».',
          'Внутри снова раздался свисток. Ребята переглянулись и пошли на звук, считая шаги, чтобы потом найти дорогу назад.',
        ],
      },
    ],
  },
  {
    id: 'book-winds',
    title: 'Карта ветров',
    kicker: 'oqy! · заметки',
    meta: '3 заметки · 9 мин',
    tone: 'sky',
    cover: 'reading',
    size_mb: 1.9,
    chapters: [
      {
        id: 'ch-hill',
        title: 'Ветер на холме',
        paragraphs: [
          'Метеостанцию поставили на холме за аулом. Там ветер сильнее, и приборы точнее показывают его скорость.',
          'Каждое утро дежурный записывает три числа: температуру, давление и скорость ветра.',
          'Через год записи сложились в карту: зимой ветер дует с северо-востока, летом — с запада.',
        ],
      },
    ],
  },
  {
    id: 'book-aul',
    title: 'Голоса аула',
    kicker: 'oqy! · истории',
    meta: '4 истории · 15 мин',
    tone: 'sun',
    cover: 'detective',
    size_mb: 4.2,
    chapters: [
      {
        id: 'ch-kui',
        title: 'Кюй дедушки',
        paragraphs: [
          'Дедушка Ержан играл на домбре один кюй каждый вечер. Он говорил, что в нём слышно, как скачут кони.',
          'Внук записал кюй на телефон и включил его в классе. Никто не услышал коней, пока учитель не попросил закрыть глаза.',
        ],
      },
    ],
  },
];

/** Initial downloads: 3 materials, 8,4 МБ (Figma 07). */
export const initialDownloads = ['book-city', 'book-depot', 'book-winds'];

export const initialReadingProgress = {
  'book-city': { chapter_id: 'ch-garden', percent: 40, minutes_left: 4, bookmark_paragraph: null }, // Figma: 40%, 4 мин
  'book-depot': { chapter_id: 'ch-whistle', percent: 0, minutes_left: 12, bookmark_paragraph: null },
  'book-winds': { chapter_id: 'ch-hill', percent: 0, minutes_left: 9, bookmark_paragraph: null },
  'book-aul': { chapter_id: 'ch-kui', percent: 0, minutes_left: 15, bookmark_paragraph: null },
} as const;

/** Figma Roadmap: 7 steps, 3 done, step 4 current. */
export const roadmapSteps: RoadmapStep[] = [
  { id: 'step-1', position: 1, title: 'Сад на крыше', status: 'done', book_id: 'book-city', chapter_id: 'ch-garden' },
  { id: 'step-2', position: 2, title: 'Автобус в восемь', status: 'done', book_id: 'book-city', chapter_id: 'ch-bus' },
  { id: 'step-3', position: 3, title: 'Свисток в тумане', status: 'done', book_id: 'book-depot', chapter_id: 'ch-whistle' },
  { id: 'step-4', position: 4, title: 'Новая глава', status: 'current', book_id: 'book-depot', chapter_id: 'ch-tracks' },
  { id: 'step-5', position: 5, title: 'Ветер на холме', status: 'locked', book_id: 'book-winds', chapter_id: 'ch-hill' },
  { id: 'step-6', position: 6, title: 'Кюй дедушки', status: 'locked', book_id: 'book-aul', chapter_id: 'ch-kui' },
  { id: 'step-7', position: 7, title: 'Финал сезона', status: 'locked', book_id: 'book-aul', chapter_id: 'ch-kui' },
];

export const achievements: Achievement[] = [
  { id: 'ach-week', title: 'Неделя в ритме', description: '7 дней подряд с текстами', tone: 'peach', earned_at: '2026-11-25T18:00:00+05:00', progress: 7, goal: 7 },
  { id: 'ach-first-review', title: 'Первый разбор', description: 'Листик проверил твой ответ', tone: 'mint', earned_at: '2026-11-03T17:20:00+05:00', progress: 1, goal: 1 },
  { id: 'ach-shelf', title: 'Своя полка', description: 'Скачай 3 материала для офлайна', tone: 'sky', earned_at: '2026-11-10T16:05:00+05:00', progress: 3, goal: 3 },
  { id: 'ach-detective', title: 'Детектив', description: 'Раскрой 3 дела в Жұмбақ', tone: 'sun', earned_at: null, progress: 1, goal: 3 },
  { id: 'ach-facts', title: 'Проверяю факты', description: 'Найди 10 ошибок', tone: 'peach', earned_at: null, progress: 4, goal: 10 },
  { id: 'ach-month', title: 'Месяц в ритме', description: '30 дней подряд с текстами', tone: 'mint', earned_at: null, progress: 7, goal: 30 },
];

/** Last 14 days for the streak calendar, oldest first. */
export const activityDays: boolean[] = [true, false, true, true, false, false, true, true, true, true, true, true, true, true];

/** «Мой разбор» opens with this. */
export const chatIntro: ChatMessage[] = [
  { id: 'm1', role: 'listik', text: 'Привет! Я Листик. Давай разберём «Сад на крыше».', created_at: '2026-11-26T10:00:00+05:00' },
  { id: 'm2', role: 'listik', text: 'Ты верно нашла причину: мох держит влагу. Это сказано прямо в тексте.', created_at: '2026-11-26T10:00:01+05:00' },
  { id: 'm3', role: 'listik', text: 'А что из этого следует для цветов? Попробуй закончить вывод одной фразой.', created_at: '2026-11-26T10:00:02+05:00' },
];

export const chatQuickReplies: { id: string; label: string; answer: string }[] = [
  { id: 'q1', label: 'Дай подсказку', answer: 'Посмотри на конец текста: что стали делать с цветами реже?' },
  { id: 'q2', label: 'Покажи пример вывода', answer: 'Например: «Мох держит влагу, поэтому цветы можно поливать реже». Причина → деталь → вывод.' },
  { id: 'q3', label: 'Объясни ещё раз', answer: 'Вывод — это не пересказ. Ты берёшь факт из текста и говоришь, что из него следует.' },
];

export const chatFallback = 'Хорошая мысль! Найди в тексте деталь, которая её подтверждает, — и вывод готов.';
