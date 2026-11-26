# Handoff: этап 1b/1c (ветка feat/routes-practice, НЕ доделано)

## Сделано
- core: форматы numeric, riddle, error_hunt, investigation (+ ответы number, error_set, verdict); check.ts (maxScoreOf, correctAnswerOf); routes.ts (Route, routeProgress, stepTasksLeft, step-паки kind `step`); тесты formats/routes.
- server: грузит content/routes → step-паки; investigation: неверный подозреваемый = 0 без ИИ, ИИ видит все показания (test/investigation.test.ts). Серверные и core тесты зелёные.
- content: math.ru.json (31 задача), reading.zhumbaktar.ru.json (загадки, поиск ошибок, 2 расследования), routes/read.ru.json и math.ru.json (4×3), packs/zhumbaktar.ru.v2.json, математика в диагностике (id прежний diagnostic-ru-v1), skills математики.
- app: TaskView + src/ui/formats.tsx (клавиатура, загадка, поиск ошибок, доска расследования с лентами), session.tsx (режимы step/zh/drill), (tabs)/paths.tsx (маршруты как в прототипе), practice.tsx, zhumbak.tsx, tests.tsx, level/profile по двум предметам, i18n ru/kk.

## Где остановился
Чинил клиентские тесты apps/mobile/test под диагностику из 12 заданий. Последняя команда могла частично примениться: проверь test/stats.test.ts (answers 13, closedAnswers 12, offlineHero 10/done), test/sync.test.ts ([1, 14], find(isClosedTask), импорт isClosedTask), test/ui-i18n.test.ts (список одинаковых ru/kk ключей + v2.hunt.logic, v2.inv.brief, v2.zh.score).

## Осталось
1. `npm test`, `npm run typecheck`, `npm run demo:sync`, `npm run build:web` — до зелёного.
2. Проверка в браузере 375 px: маршрут (шаг→результат→следующий шаг), повтор шага не двигает маршрут, расследование (ленты, ↻, вывод, офлайн), загадка, поиск ошибок, числовой ввод, Практика/Сегодня.
3. Обновить docs/ARCHITECTURE.md (форматы, маршруты, step-паки) и статус в docs/PLAN.md.
4. Казахский: маршруты и математика пока только ru (клиент падает обратно на ru с плашкой).
5. PR в main от пользователя, без упоминаний Claude.

Как только закончите работу над этим этапом - удалите этот документ! 
