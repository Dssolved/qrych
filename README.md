<img src="assets/brand/logo.svg" width="72" alt="QRych logo" />

# QRych

Планы, идеи, решения и устройство приложения — в [docs/](docs/README.md).

Личный учёт расходов: сканируешь QR с фискального чека — позиции, цены и магазин подтягиваются от ОФД
и раскладываются по категориям. Плюс обычный ручной ввод, как в Money Manager.

## Как устроено

- **Expo SDK 58 / React Native**, TypeScript, Expo Router (нативные вкладки).
- **SQLite на телефоне** через `expo-sqlite` + Drizzle ORM. Сервера нет, данные только на устройстве,
  бэкап — экспорт JSON (вкладка «Ещё»).
- **Чеки**: QR → `src/lib/ofd.ts` → открытый JSON API `consumer.oofd.kz`. Если ОФД ещё не отдаёт чек,
  он сохраняется со статусом «ожидает» и перепроверяется при открытии приложения.
- **Категории**: каждая позиция чека — в своей категории. Назначил категорию товару один раз —
  дальше она подставляется сама (по коду товара `ntin`, иначе по названию).
- Деньги хранятся в тиынах (integer), даты — локальной строкой как на чеке.

## SSL и Android

`consumer.oofd.kz` не отдаёт промежуточный сертификат GoGetSSL. Android сам его не докачивает,
поэтому сертификат лежит в `assets/certs/` и подключается плагином `plugins/withOfdCertificates.js`
(network security config, только для `oofd.kz`).
Следствие: **в Expo Go загрузка чеков на Android не работает**, нужен свой билд (dev build или APK).

## Запуск

```bash
npm install
npm test            # тесты парсера чеков
npm run typecheck
npm run lint
```

Сборка APK в облаке EAS (нужен бесплатный аккаунт expo.dev):

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android   # dev-клиент
npx expo start                                                        # и подключиться с телефона
```

`--profile preview` — standalone APK для повседневного пользования, без dev-сервера.

## Схема БД

`src/db/schema.ts` → `npm run db:generate` создаёт миграцию в `drizzle/`, применяется при старте приложения.
