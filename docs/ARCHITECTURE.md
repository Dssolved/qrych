# Как устроено

## Стек
Expo SDK 58 (React Native 0.88, React 19.3), TypeScript, Expo Router с нативными вкладками.
SQLite на телефоне через `expo-sqlite` + Drizzle ORM. i18next для RU/EN. Сервера нет.

## Код
```
src/app/            экраны (Expo Router: файл = экран)
  (tabs)/           Операции, Статистика, Настройки
  scan.tsx          сканер QR
  add.tsx           ручной ввод
  transaction/[id]  чек или операция
src/components/     общие компоненты (Icon, Keypad, CategoryPicker, ui)
src/db/             схема, запросы (repo.ts), реактивный хук useDbQuery
src/lib/            ofd.ts (чеки), autocat.ts (словарь), theme, settings, dates, money
src/i18n/           переводы
drizzle/            миграции (генерируются из schema.ts + ручные SQL с данными)
plugins/            config-плагины: сертификат ОФД, CMake на Windows
scripts/            сборка и установка APK
```

## Данные
- `transactions` — операция: чек или ручная. Деньги в тиынах (integer), дата — локальная строка `YYYY-MM-DDTHH:mm:ss`.
- `items` — позиции; у каждой своя категория и `category_source`: `user` (выбрано руками), `rule` (выучено), `store` (правило магазина), `dict` (словарь).
- `categories` — двухуровневые. У встроенных есть `key` для перевода и словаря.
- `category_rules` — выученное: `ntin:<код>`, `name:<название>`, `bin:<БИН магазина>`.
- `merchants` — пользовательские названия магазинов по БИН.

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
npm test             # парсер чеков, словарь, калькулятор, переводы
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
Размеры и насыщенность — только из шкалы `src/lib/typography.ts` (роли `display`, `title`, `headline`, `body`, `footnote`...). В стилях: `makeStyles((c, t) => ({ title: { ...t.title, color: c.text } }))`. Шрифт приложения — Onest, загружается при старте (`useFonts` в корневом layout).

## Иконки и логотип
Логотип — глиф в `scripts/icons.mjs`. `npm run icons` генерирует иконку, адаптивную и монохромную иконки Android, заставку (светлую и тёмную), favicon и инвертированные иконки QRych Dev (`assets/dev/`). После изменения иконок нужна пересборка (`npm run apk:dev`, `npm run apk`).

## Миграции
Меняешь `src/db/schema.ts` → `npm run db:generate`. Данные (сиды, переименования) — отдельной миграцией `npx drizzle-kit generate --custom`. Миграции применяются при старте приложения.
