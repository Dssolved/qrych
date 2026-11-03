# Как устроено

## Стек
Expo SDK 58 (React Native 0.88, React 19.3), TypeScript, Expo Router с нативными вкладками.
SQLite на телефоне через `expo-sqlite` + Drizzle ORM. i18next для RU/EN. Сервера нет.

## Код
```
src/app/                 экраны (Expo Router: файл = экран)
  _layout.tsx            миграции БД, dev-шрифты для сравнения, тема, Stack
  (tabs)/                нативные вкладки: index (Операции), stats, settings
  scan.tsx               сканер QR с анимациями и вибрацией; рамка — ориентир (сканируется весь кадр); auto-zoom — патч expo-camera
  add.tsx                ручной ввод в три шага на одном экране: сумма (Keypad) → категория (частые плашками + сетка) → детали (дата календарём, комментарий с подсказками, «Где» с подсказками по категории); «Разделить» гоняет те же шаги для части покупки; «+» — сохранить и следующую. Варианты верха и деталей — dev Entry top / Entry details
  transaction/[id].tsx   чек или операция: позиции, «Разобрать», переименование магазина
  category/[id].tsx      разбор категории за период: подкатегории, тренд, все покупки (id = 'none' — без категории)
  categories/            управление категориями (из настроек): index — список разделов, [id] — правка ('new' + kind/parent)
  bank-notifications.tsx собранные уведомления Kaspi как есть (образцы для разбора), «Поделиться» — JSON
src/components/
  Tap.tsx                нажатие: пружинка (кнопки) или нативный ripple (highlight: строки, клавиши, плитки)
  LazyTab.tsx            вкладка рендерится только после первого открытия
  ui.tsx                 Button, IconButton, Segmented (скользящая подложка), Toggle, Card, EmojiTile, MonthSwitcher
  Keypad.tsx             клавиатура с калькулятором (логика в lib/calc.ts)
  CategoryPicker.tsx     нижнее меню выбора категории (в чеке)
  CategoryRow.tsx        строка категории для управления (эмодзи, имя, число подкатегорий, ручка)
  SortableList.tsx       список с перетаскиванием за ручку (PanResponder + Reanimated, без gesture-библиотек)
  charts.tsx             DonutChart и BarChart на react-native-svg с анимацией Reanimated
  PeriodBar.tsx          неделя / месяц / год / свой период (системный выбор даты Material 3)
  Icon.tsx               Material Symbols / SF Symbols по имени
  listLayout.ts          сетка главной: отступ карточек, рамка, отступ строк → колонки иконок и сумм
  PeriodSwap.tsx         смена месяца / периода без пустого кадра и наложения: старый слой на экране, пока новый не выложен, затем перелистывание на UI-потоке; не больше двух слоёв
  CalendarSheet.tsx      выбор даты нижней панелью (сетка месяца с понедельника, «Сегодня» / «Вчера»), без нативного модуля
  TxRow.tsx              строка операции списка (плитка, название, подзаголовок, сумма); её же рисует превью ручного ввода
  ReceiptIcon.tsx        свой глиф «чек с QR-уголком» (SVG) и плитка операции по QR в списке
  DayHeader.tsx          липкий заголовок дня над его карточкой: число, день недели, месяц и год, сумма за день плашкой по колонке сумм
  MonthSummary.tsx       шапка главной: расходы, доходы, итог; тап скрывает её суммы (crossfade)
src/db/
  schema.ts, client.ts   Drizzle-схема и подключение
  repo.ts                все запросы и изменения: чеки, ручные операции, правила, бэкап
  receiptChecks.ts       перепроверка ожидающих чеков (при открытии, раз в 2 мин, 30 с на экране чека, 3 дня), «Проверяем…», плашка «чек разобран»
  analytics.ts           чтения по месяцу и периоду (диапазоны дат — через индекс): месяц главной, агрегаты статистики по категориям, месяцам, магазинам, топ товаров
  monthCache.ts          месяц главной (запросы + дни + элементы списка) в кэше; соседние месяцы считаются заранее; запись в transactions/items сбрасывает кэш
  useDbQuery.ts          реактивный запрос: перечитывает при изменении указанных таблиц
  demo.ts                демо-данные для QRych Dev
src/lib/
  ofd.ts                 разбор QR, запрос к ОФД, парсинг чека, коды ошибок
  autocat.ts             словарь ключевых слов → ключ категории; DICTIONARY_VERSION — при смене позиции чеков от словаря раскладываются заново (reguessReceiptItems)
  calc.ts                калькулятор суммы
  notes.ts               подсказки комментариев и #теги (теги живут в тексте комментария, отдельной таблицы нет)
  kaspiNotifications.ts  JS-обёртка нативного сборщика уведомлений Kaspi (на iOS — пустышка)
  nav.ts                 openScreen — переход между экранами без двойных тапов
  period.ts              периоды аналитики: полуоткрытые диапазоны дней [start, end) строками "YYYY-MM-DD"
  stats.ts               свёртка сумм до корневых категорий, проценты, подписи месяцев
  theme.ts               палитра, makeStyles, useTypography; palette.generated.ts — сгенерированные цвета
  typography.ts          шрифты и шкала текста
  settings.ts            настройки (язык, тема, скрытие сумм шапки, dev-переключатели) в expo-sqlite/kv-store; неизвестные ключи при чтении отбрасываются
  motion.ts              длительность перелистывания месяцев, направление смены
  listSections.ts        группировка операций месяца по дням для главной, итоги дня и месяца; элементы списка (липкий заголовок + карточка)
  calendar.ts            сетка месяца для календаря
  labels.ts              подписи плиток: перенос только между словами
  stores.ts              подсказки «Где»: сначала места выбранной категории
  swipe.ts               когда горизонтальный жест — свайп по месяцам и куда он листает
  scanLog.ts             журнал сканов (время камеры, поиска кода, ОФД) в kv-store, последние 50
  dates.ts, money.ts, errors.ts
src/hooks/useCategories.tsx CategoriesProvider + useCategories: одно дерево категорий на приложение, имена, цвета
src/hooks/useAfterFirstFrame.ts  отложить тяжёлую часть экрана на кадр
src/hooks/useMonthSwipe.ts  свайп влево / вправо = соседний месяц или период (PanResponder, решения — lib/swipe.ts)
src/lib/perf.ts          метки времени для замеров (активны только с EXPO_PUBLIC_PERF=1)
src/i18n/                ru.ts, en.ts, инициализация
drizzle/                 миграции (сгенерированные + ручные SQL с данными)
plugins/                 config-плагины: сертификат ОФД, CMake на Windows, тема Material 3
patches/                 patch-package: expo-camera — включён auto-zoom ML Kit (см. DEVELOPMENT → «Патчи»)
modules/kaspi-notifications/  свой нативный модуль (Kotlin): NotificationListenerService ловит уведомления Kaspi → очередь в файле → JS переносит в bank_notifications
scripts/                 сборка/установка APK, dev-сервер, генераторы палитры и иконок, phone.sh — безопасные тапы по телефону через adb
```

## Соглашения
- Реактивность данных: `useDbQuery(() => query(), ['tables'], param)` — Drizzle `useLiveQuery` следит только за основной таблицей и пропускает join. `useTablesVersion(tables)` — версия таблиц для своих кэшей (как `monthCache`).
- Запросы по датам — только диапазоном `occurred_at >= start AND occurred_at < end` (`LIKE 'YYYY-MM%'` индекс не использует); `src/db/analytics.test.ts` проверяет планы запросов на мигрированной базе.
- Ключи переводов категорий: в БД `food.meat`, в ресурсах i18n `food/meat` (точка в i18next означает вложенность).
- Ошибки ОФД хранятся кодом `code|detail` и переводятся при показе (`lib/errors.ts`).
- Анимации — Reanimated 4: layout-анимации `FadeIn/FadeOut/LinearTransition`, shared values только через `.get()/.set()` (требование линтера React Compiler).
- Линтер с правилами React Compiler: не читать ref и не вызывать `Date.now()` во время рендера, массивы зависимостей — литералы.
- Ручная операция — одна позиция, или несколько, если покупку разделили по категориям (первая позиция — остаток в основной категории, `name` у ручных позиций не показывается, вместо него категория); чек — операция с позициями. Аналитика суммирует позиции.
- Переходы между экранами — через `openScreen` (`src/lib/nav.ts`): он гасит двойные тапы.

## Производительность — правила
- Категории читать только через `useCategories()` (общий `CategoriesProvider` в корне), не делать своих запросов категорий.
- Плотные нажимаемые элементы (строки, клавиши, плитки) — `Tap highlight` (нативный ripple); пружинистый `Tap` без `highlight` — только для штучных кнопок.
- Тяжёлые вкладки оборачивать в `LazyTab`; блоки ниже первого экрана можно рисовать кадром позже (`useAfterFirstFrame`).
- Даты форматировать через `formatDate` (кэш `Intl.DateTimeFormat`), не `toLocaleDateString`.
- Шрифт приложения встроен нативно (`expo-font` в `app.json`), не грузить его через `useFonts`.
- React Compiler включён (`experiments.reactCompiler`) — код должен проходить его правила линтера.
- Перед и после оптимизаций — замеры (DEVELOPMENT → «Производительность»).

## Данные
- `transactions` — операция: чек или ручная. Деньги в тиынах (integer), дата — локальная строка `YYYY-MM-DDTHH:mm:ss`.
- `items` — позиции; у каждой своя категория и `category_source`: `user` (выбрано руками), `rule` (выучено), `store` (правило магазина), `dict` (словарь).
- `categories` — двухуровневые. У встроенных есть `key` для перевода и словаря; `renamed` — пользователь переименовал встроенную (показываем `name`, ключ остаётся); `color` — выбранный цвет раздела (ключ палитры); `archived` — скрыта из выбора и автокатегорий, но видна в истории и статистике. `useCategories`: `roots`/`children` — только активные (для выбора), `allRoots`/`allChildren`/`byId` — все.
- `category_rules` — выученное: `ntin:<код>`, `name:<название>`, `bin:<БИН магазина>`.
- `merchants` — пользовательские названия магазинов по БИН.
- `bank_notifications` — уведомления Kaspi как есть (заголовок, тексты, время), `uid` против дублей. Пока только сбор образцов; разбор в операции — следующий шаг.

Аналитика всегда суммирует позиции, а не операции.

## Чек по QR
1. QR → `parseQrUrl` → параметры `f, i, s, t`, хост из белого списка (`consumer.oofd.kz`).
2. Операция сразу сохраняется со статусом `pending` и суммой из QR.
3. `fetchReceiptJson` → `parseReceipt` → позиции, магазин, адрес.
4. Категории: правило товара → правило магазина → словарь → без категории.
5. Если ОФД не отдал чек — статус `pending`, перепроверка при открытии приложения (не чаще раза в 10 минут) и вручную.

Ошибки хранятся кодом (`http|500`) и переводятся при показе.

## Две версии на телефоне
| | QRych | QRych Dev |
| --- | --- | --- |
| Пакет | `kz.qrych.app` | `kz.qrych.app.dev` |
| Данные | настоящие | свои, тестовые (отдельная база) |
| Код | вшит в APK | грузится с компьютера (Metro), правки прилетают сразу |
| Сборка | `npm run apk` + `npm run apk:install` | `npm run apk:dev` (собрать и поставить) |

Варианты задаёт `app.config.ts` по переменной `APP_VARIANT=development`.

## Ежедневная разработка
```bash
npm run dev          # adb reverse по USB + Metro; открыть QRych Dev на телефоне
```
Пересобирать QRych Dev нужно только после добавления нативного модуля или изменения `app.json` / `plugins/`.
QRych (настоящий) пересобирается пачкой, когда изменения проверены в Dev (см. «Следующая сборка» в ROADMAP).

## Сборка и проверки
```bash
npm run apk          # release APK (prebuild + gradle, arm64)
npm run apk:install  # поставить release на телефон
npm run apk:dev      # собрать и поставить QRych Dev
npm test             # парсер чеков, словарь, калькулятор, переводы, планы запросов (vitest, алиас @/ — vitest.config.ts)
npm run typecheck
npm run lint
```
Папка `android/` генерируется (`expo prebuild`) и не хранится в git; нативные настройки — только через `app.json`, `app.config.ts` и `plugins/`. При смене варианта скрипт делает чистый prebuild (метка `android/.qrych-variant`).

На Windows нужен CMake 3.31+ в Android SDK (Android Studio → SDK Manager → SDK Tools → CMake), плагин `withWindowsCmake` подхватит самый новый.

## Цвета
Все цвета — из `usePalette()` (`src/lib/theme.ts`), никаких hex в экранах. Сами значения генерируются:
`scripts/palette/oklch.mjs` (описание в OKLCH) → `npm run palette` → `src/lib/palette.generated.ts`. Генератор проверяет контраст по WCAG и падает, если пара не проходит.
У каждой корневой категории свой цвет (`categoryColor(palette, key)`): `color` для полос и графиков, `tint` для подложки эмодзи.

## Текст
Размеры и насыщенность — только из шкалы `src/lib/typography.ts` (роли `display`, `title`, `headline`, `body`, `footnote`...). В стилях: `makeStyles((c, t) => ({ title: { ...t.title, color: c.text } }))`. Шрифт приложения — Onest, встроен в APK нативно (`expo-font` в `app.json`).

## Иконки и логотип
Логотип — глиф в `scripts/icons.mjs`. `npm run icons` генерирует иконку, адаптивную и монохромную иконки Android, заставку (светлую и тёмную), favicon и инвертированные иконки QRych Dev (`assets/dev/`). После изменения иконок нужна пересборка (`npm run apk:dev`, `npm run apk`).

## Миграции
Меняешь `src/db/schema.ts` → `npm run db:generate`. Данные (сиды, переименования) — отдельной миграцией `npx drizzle-kit generate --custom`. Миграции применяются при старте приложения.
