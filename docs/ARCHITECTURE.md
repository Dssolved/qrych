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

## Сборка
```bash
npm run apk          # prebuild + gradle, arm64, release APK
npm run apk:install  # поставить на подключённый телефон
npm test             # парсер чеков, словарь, переводы
npm run typecheck
npm run lint
```
Папка `android/` генерируется (`expo prebuild`) и не хранится в git; нативные настройки — только через `app.json` и `plugins/`.

На Windows нужен CMake 3.31+ в Android SDK (Android Studio → SDK Manager → SDK Tools → CMake), плагин `withWindowsCmake` подхватит самый новый.

## Миграции
Меняешь `src/db/schema.ts` → `npm run db:generate`. Данные (сиды, переименования) — отдельной миграцией `npx drizzle-kit generate --custom`. Миграции применяются при старте приложения.
