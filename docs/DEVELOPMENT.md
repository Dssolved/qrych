# Разработка: окружение и решение проблем

Практический справочник: как устроено рабочее место, как запускать, что делать, когда что-то зависло.

## Работа вдвоём
Делают двое: Артём — Android и основная разработка, друг Артёма — iOS-версия для себя. Правила коротко — в `CLAUDE.md` → «Работа вдвоём»; здесь — как это выглядит на деле.
- **Доступ:** приватный репозиторий `Dssolved/qrych`, второй — collaborator. Защита веток на бесплатном плане для приватных репозиториев не включается, поэтому «не коммитить в `master`» — договорённость, а не запрет GitHub.
- **Цикл задачи:** `git fetch` → `git switch -c <задача> origin/master` → коммиты → перед PR `git merge origin/master` (или rebase) → push ветки → PR в `master`. В описании PR: что сделано, что проверить на Android, что на iOS. После слияния ветку удалить.
- **Кто сливает:** автор PR, когда CI зелёный и, если правка общего кода заметна на чужой платформе, второй посмотрел. Документация и правки только своей платформы — можно сливать самому.
- **CI** (`.github/workflows/ci.yml`): на каждый PR и пуш в `master` — `npm ci`, typecheck, lint, тесты на Ubuntu. Сборок нет: Android проверяет Артём, iOS — друг, каждый на своём телефоне.
- **Конфликты:** в `docs/` (ROADMAP, DECISIONS, CHANGELOG) обычно оставить обе стороны; `package-lock.json` — не руками, а `npm install` после слияния `package.json`; миграции `drizzle/` — номер должен быть следующим после `master`, при совпадении свою пересоздать (`npm run db:generate`) и поправить список миграций данных бэкапа.
- **Версия приложения** (`app.json` → `version`) общая; поднимает тот, кто выпускает сборку, отдельным коммитом в PR.
- **Данные у каждого свои**, на телефоне; синхронизации нет. Для разработки — демо-данные (dev-раздел настроек), не чужие бэкапы.
- **Claude:** общие правила — `CLAUDE.md` (в git), личные — `CLAUDE.local.md` у каждого (в `.gitignore`).

## iOS
Код почти весь общий (TypeScript), но часть пока сделана только под Android:
- **Пуши Kaspi** (`modules/kaspi-notifications`, волна 4) — на iOS невозможны: система не даёт приложению читать чужие уведомления. Что делать вместо этого на iPhone, решает друг.
- **Сканер:** патч `patches/expo-camera…` ускоряет чтение QR только на Android (`buildFromSource` — Android); на iOS сканер стандартный, качество на мятых чеках проверить отдельно.
- **ОФД:** плагин `withOfdCertificates` чинит неполную цепочку сертификатов `oofd.kz` для Android; iOS по описанию достраивает её сам — проверить на первом чеке.
- **Плагины только для Android:** `withMaterial3Theme`, `withWindowsCmake`; скрипты `apk*`, `dev`, `scripts/phone.sh` — adb.
- **Сборка iOS:** на Mac с Xcode — `APP_VARIANT=development npx expo run:ios` (dev-сборка «QRych Dev», `kz.qrych.app.dev`; без переменной — «QRych», `kz.qrych.app`, см. `app.config.ts`); без Mac — `eas build --platform ios --profile development` (в `eas.json` профилю `development` тогда стоит добавить `"env": { "APP_VARIANT": "development" }`). Установка на свой iPhone: бесплатный Apple ID — сборка живёт 7 дней; Apple Developer ($99/год) — нормальная установка и TestFlight.
- Найденное при адаптации — в этот раздел: что работает иначе, что пришлось обойти.

## Рабочее место Артёма
- Windows 11, проект в `F:\dev\qrych` (короткий путь обязателен — см. DECISIONS «Проект в F:\dev\qrych»).
- Node 24, JDK 21, Android SDK в `%LOCALAPPDATA%\Android\Sdk` (Android Studio установлен), CMake 3.31.6 в SDK.
- `adb` **не в PATH**: полный путь `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe` (в bash: `"$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"`). Скрипты в `scripts/` находят его сами.
- Телефон: Nothing Phone (1), модель A063, arm64-v8a, экран 1080×2400, подключён по USB с отладкой. Системный язык телефона — английский, поэтому в режиме «как в системе» приложение на английском.
- Python не установлен — вспомогательные скрипты писать на Node.
- Git: `core.autocrlf` даёт CRLF в рабочей копии; `.gitattributes` нормализует в LF. Скрипты, которые ищут текст в файлах, должны сначала делать `.replace(/\r\n/g, '\n')`.
- В окружении включён `NoDefaultCurrentDirectoryInExePath`: cmd не ищет программы в текущей папке, поэтому `gradlew.bat` и подобное вызывать по полному пути (так и сделано в `scripts/android.mjs`).

## Две версии приложения
- **QRych** (`kz.qrych.app`) — настоящие данные пользователя. Ставится только пачкой и только когда пользователь скажет: `npm run apk` → `npm run apk:install`. Обновление ставится поверх, данные сохраняются.
- **QRych Dev** (`kz.qrych.app.dev`) — для разработки и тестов, своя база (там сейчас демо-данные). Ставится `npm run apk:dev`; нужно только после нового нативного модуля или изменений `app.json` / `app.config.ts` / `plugins/` / иконок.
- В QRych Dev в настройках есть dev-раздел: переключатели **Palette · dev** и **Font · dev** (сравнение вариантов) и **Fill with demo data** (`src/db/demo.ts`). В настоящем QRych этого раздела нет (`__DEV__`), палитра там всегда ink, шрифт — Onest.

## Ежедневный цикл
```bash
npm run dev     # adb reverse tcp:8081 + Metro; держит проброс порта живым при переподключении USB
```
Открыть QRych Dev сразу на dev-сервере (если он показывает экран ошибки подключения):
```bash
adb shell am start -a android.intent.action.VIEW -d "qrych-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" kz.qrych.app.dev
```
Правки JS/TS прилетают на телефон за секунды (Fast Refresh). Изменения в модулях вне компонентов (например `theme.ts`) иногда требуют полного перезапуска приложения — `am force-stop kz.qrych.app.dev` и команда выше.

Проверки перед коммитом: `npm run typecheck`, `npm run lint`, `npm test`.

`console.log` из приложения печатается в вывод Metro (`npm run dev`), нативные логи — в `adb logcat` (фильтр по процессу: `adb logcat --pid=$(adb shell pidof kz.qrych.app.dev)`; камера сильно шумит, буфер быстро переполняется — смотреть сразу после действия).

## Скриншоты и управление телефоном
```bash
adb exec-out screencap -p > shot.png          # скриншот
adb shell input tap X Y                       # тап в пикселях экрана 1080×2400
adb shell input text "abc" ; adb shell input keyevent 4   # ввод текста; «назад»
```
Превью скриншота показывается уменьшенным до 900×2000 — координаты из превью умножать на 1.2.

**Тапать только когда на экране QRych.** Это личный телефон: «назад» может выйти из приложения, и слепые тапы попадут в другие приложения (2026-11-01 так случайно ушёл звонок из «Телефона»). Перед серией тапов проверять фокус и не жать «назад» вслепую:
```bash
adb shell dumpsys window | grep mCurrentFocus   # должно быть kz.qrych.app.dev/…
```
Если фокус не на QRych — открыть его командой из «Ежедневного цикла», а не тапами.

**Всплывающие уведомления проверка фокуса не ловит.** 2026-11-04 тап по переключателю периода (верх экрана) попал во всплывшее уведомление Telegram и открыл чат поверх QRych Dev (ничего не отправилось). Перед тапом в верхней трети экрана (вкладки периода, стрелки, шапки) — свежий скриншот и тап сразу по нему; если сверху уведомление — подождать, пока уйдёт.

Готовые помощники с этой проверкой — `scripts/phone.sh` (в bash: `. scripts/phone.sh`, затем `openapp`, `tap X Y`, `swipe`, `key`, `text`, `shot имя`). Каждое действие сначала проверяет фокус и останавливается, если на экране не QRych Dev. Для настоящего QRych: `PHONE_APP=kz.qrych.app`. Посмотреть базу QRych Dev с компьютера: скачать `files/SQLite/qrych.db` (+ `-wal`, `-shm`) через `adb exec-out run-as kz.qrych.app.dev cat …` и открыть `node:sqlite` (`new (require('node:sqlite').DatabaseSync)(path)`).
Нижние вкладки: Операции (180, 2200), Статистика (540, 2200), Настройки (900, 2200). Кнопки на главном: «+» (944, 1794), скан (944, 1975).

## Когда что-то зависло
| Симптом | Что делать |
| --- | --- |
| QRych Dev после повторного открытия (`openapp`, когда он уже запущен) или после переустановки — пустой чёрный или белый экран | В logcat `Couldn't connect to "ws://localhost:8081…"` — пропал проброс порта. `adb reverse tcp:8081 tcp:8081`, `am force-stop kz.qrych.app.dev`, затем `openapp` и подождать до ~50 с: в dev-режиме JS грузится долго; готово, когда в `logcat` есть `Running "main"` |
| QRych Dev: «Failed to connect to localhost:8081» | Metro не запущен или пропал проброс: `npm run dev` (сам восстанавливает `adb reverse`), затем команда открытия выше |
| `curl http://localhost:8081/status` не отвечает, хотя порт занят | Metro завис. Найти процесс на 8081 (`Get-NetTCPConnection -LocalPort 8081`), убить, запустить `npm run dev` заново |
| После остановки фоновой задачи `npm run dev` порт 8081 всё ещё занят | Остался «осиротевший» `node ... expo start` — убить его по PID (см. строку выше) |
| `/status` отвечает, но бандл не собирается (приложение висит на загрузке) | Metro застрял на кэше — обычно после `npm install`/`expo install`. Остановить и запустить `npm run dev -- --clear` |
| В bash `curl localhost:8081` молчит, а Metro жив | Проверять через `127.0.0.1` — `localhost` может уйти в IPv6 |
| `adb devices` висит | Висят старые `adb.exe`: `Get-Process adb \| Stop-Process -Force`, затем `adb start-server` |
| Gradle: `llvm-strip` не запускается / ninja CMake падает без причины | Разовый сбой на Windows (файл занят). `scripts/build-apk.mjs` сам повторяет Gradle один раз; если упало дважды — запустить сборку ещё раз |
| Скрипты висят на первом вызове `adb` | Завис adb-сервер (обычно после прерванных команд): перезапустить его, см. строку про `adb devices` |
| Установка висит, а на телефоне окно Google Play Protect «Send app for a security check?» | Установка ждёт ответа в этом окне — его выбирает Артём (это настройка безопасности телефона), после ответа установка продолжается сама. Проверка фокуса: `adb shell dumpsys window | grep mCurrentFocus` → `PlayProtectDialogsActivity` |
| `apk:dev` / `apk:install` собрали APK, но висят на «Performing Streamed Install» | Зависла установка через adb (бывает часто). Перезапустить adb (строка выше) и поставить вручную с таймаутом: `timeout 180 adb install -r android/app/build/outputs/apk/debug/app-debug.apk` (для release — `.../release/app-release.apk`). Надёжнее собирать без `--install` (`node scripts/build-apk.mjs --dev`) и ставить так. Если и так висит — `adb push …/app-release.apk /data/local/tmp/qrych.apk`, затем `adb shell pm install -r /data/local/tmp/qrych.apk` (может не вернуть ответ, но поставить — проверять по `dumpsys package kz.qrych.app | grep lastUpdateTime`) |
| В QRych Dev красный экран «Cannot find native module …» | JS уже использует новый нативный модуль, а на телефоне старая сборка (Fast Refresh успел прислать код до пересборки). Пройдёт после установки новой сборки |
| Правка нативного кода модуля Expo (патч) не работает | Модуль подключён уже скомпилированным; добавить его в `expo.autolinking.android.buildFromSource` в `package.json` (см. «Патчи») |
| Gradle: `Filename longer than 260 characters` | Нет CMake 3.31+ в SDK или проект не в коротком пути |

Сборки идут 5–8 минут — запускать в фоне. `scripts/build-apk.mjs` при смене варианта (release ↔ dev) делает `prebuild --clean`.
**Перед нативной сборкой останавливать Metro** (и запускать после): пересоздание `android/` и Gradle генерируют тысячи файловых событий, Metro от этого зависает. Остановить: процессы `node` с `scripts/dev.mjs` и `expo/bin/cli start` в командной строке (`Get-CimInstance Win32_Process -Filter "Name='node.exe'"`).

## Облачная сессия (Claude Code в облаке)
Код можно отдавать облачной сессии на `Dssolved/qrych` (приватный репозиторий, Claude GitHub App установлен на него). Она не видит телефон: проверку, выбор вариантов, сборку и установку делает локальная сессия.
- **Задание** — самодостаточное: файлы, правила проекта (i18n, палитра, шкала, `Tap`, `openScreen`, без новых нативных пакетов), что сделать по пунктам, что я вижу на телефоне (размеры, отступы в dp, что с чем не выровнено), «готово, когда» (typecheck / lint / test, ветка, PR, ROADMAP/DECISIONS). Вкусовое — 2–3 варианта на временном dev-переключателе в настройках QRych Dev, потом лишнее убирается.
- **Ветка** — новая от свежего `origin/master` на каждую задачу, свой PR; сливает не облако. Подписку на события PR не включать. Облако не видит `CLAUDE.local.md` — нужное из него переносить в задание.
- **Результат** приходит только веткой/PR (облако не отвечает в эту сессию): `git fetch`, ветку локально, typecheck / lint / test, Metro → QRych Dev, проверка на телефоне; найденное — следующим сообщением в облако или мелкой правкой здесь.
- **Не отдавать в облако личные данные** (экспорт MM, бэкапы): формат описать словами, тесты — на синтетических данных; настоящий файл прогонять здесь, локально.
- **Подвохи, которые уже ловили:** `File.copy` в expo-file-system асинхронный (без `await` копия пустая); `PanResponder` в capture-фазе: `x0` ещё 0; layout-анимации Reanimated не срабатывают для отложенного рендера; системные окна выбора файла/папки на телефоне проходит Артём, не adb.
- Слияние: если ветка отстала от `master` только документацией — `git merge origin/master` в ветку, конфликты в ROADMAP/DECISIONS — оставить обе стороны.

## Производительность
Замеры — метками в коде (`src/lib/perf.ts`: `perfMark`, `perfReport`, `usePerfMount`). Они пишут в лог только при `EXPO_PUBLIC_PERF=1`, иначе ничего не делают.

```bash
EXPO_PUBLIC_PERF=1 npm run dev -- --no-dev --minify --clear   # продакшн-JS в QRych Dev
bash scripts/perf.sh after                                     # 3 холодных старта, 5× ручной ввод, 5× чек
adb logcat -s ReactNativeJS | grep "\[perf\]"                   # или смотреть вручную
```
Смена месяца на главной меряется всегда в QRych Dev (`devMark` / `devReport`, без `EXPO_PUBLIC_PERF`): в логе Metro `[perf] month 2026-10 (150 tx, 900 items): queries … build …` — запросы и сборка месяца (только когда месяца нет в кэше) и `[perf] month change → commit / → frame` — от жеста или стрелки до коммита и до первого кадра нового месяца. Объём для замеров — кнопка `Fill with 3 years` в dev-разделе настроек (~150 операций в месяц за 36 месяцев, половина — чеки на 5–15 позиций; нажимать на пустой базе, повторное нажатие добавит ещё столько же).
Мерить только в продакшн-режиме: dev-режим в разы медленнее и искажает картину. Для сценария нужны демо-данные в QRych Dev (вторая строка списка — чек).
Оговорка: в этом режиме JS приходит исходником и компилируется на телефоне, поэтому старт и первые показы экранов медленнее, чем в настоящем APK (там байткод Hermes).

Замеры 2026-10-31 (Nothing Phone 1, продакшн-JS), до → после оптимизации:

| Сценарий | До | После |
| --- | --- | --- |
| Ручной ввод: монтирование / первый кадр | 170–190 / 323–351 мс | 100–115 / 220–240 мс |
| Чек: монтирование / первый кадр | 120–160 / 187–256 мс | 60–68 / 188–257 мс |
| Старт → первый кадр списка | 1800–1880 мс | 1150–1260 мс |
| Первое открытие статистики: монтирование / первый кадр | 316–339 / 559–601 мс | 186–212 / 411–461 мс |

Что дало эффект: шрифт Onest встроен нативно (старт ждал загрузку 12 файлов шрифтов из JS ~950 мс); ленивые вкладки (статистика монтировалась при старте, ~600 мс); нативный ripple вместо Reanimated у плотных элементов (клавиши, плитки, строки); один общий индекс категорий вместо запроса в каждом компоненте; React Compiler; кэш `Intl`-форматтеров; без анимаций появления плиток при открытии ручного ввода; в статистике нижние блоки рисуются кадром позже. SQL-запросы статистики — ~15 мс, не узкое место.

## ОФД и чеки: проверка с компьютера
- API: `https://consumer.oofd.kz/api/consumer-proxy/api/tickets/get-by-url?f=..&i=..&s=..&t=..` (параметры из QR как есть).
- Сервер не отдаёт промежуточный сертификат GoGetSSL: в Node запрос делать с `ca: [...tls.rootCertificates, <assets/certs/gogetssl_rsa_dv_ca.crt>]` через `node:https`, иначе `UNABLE_TO_GET_ISSUER_CERT`. В приложении это решено плагином `withOfdCertificates`.
- Тестовый чек Small (работает): `http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842`. Его ответ — фикстура `src/lib/__fixtures__/oofd-small.json`.
- Чек Magnum (не работает, `500 INTERNAL_ERROR`): `https://consumer.oofd.kz/?i=1097876&f=010100805135&s=9423.00&t=20261031T112507`. 2026-11-01 чек отсканирован в QRych Dev — ссылка из QR **в точности та же**, опечатки не было; ОФД всё ещё отвечает 500 через ~28 часов после покупки. Значит, сбой на стороне ОФД/кассы, не наш. Версии: касса Magnum ещё не передала чек в ОФД (автономный режим, до 72 часов) или чек этой кассы ОФД не отдаёт вовсе. Приложение держит такой чек в «ожидании» и перепроверяет само. Если через 3+ дня всё ещё 500 — проверить ссылку в браузере на consumer.oofd.kz и, если и там ошибка, такие чеки вводить вручную (разделение по категориям).

## Патчи (patch-package)
`patches/expo-camera+58.0.14.patch` включает в сканере auto-zoom ML Kit (`ZoomSuggestionOptions`): если QR в кадре, но слишком мелкий, ML Kit подсказывает зум, и камера плавно (~0,3 с) приближает — как встроенный сканер. Expo этого не включает сам. Патч применяется на `npm install` (`postinstall`). После обновления expo-camera: проверить, что патч применился (`npx patch-package` ругнётся, если нет), при необходимости поправить файлы в `node_modules/expo-camera/android/...` и пересоздать: `npx patch-package expo-camera`. На Windows patch-package падает, пока в `node_modules/expo-camera/android/` лежит `build/` от прошлой сборки (длинные пути) и из-за CRLF: сначала `rm -rf node_modules/expo-camera/android/build node_modules/expo-camera/android/.cxx`, затем `GIT_CONFIG_COUNT=3 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false GIT_CONFIG_KEY_1=core.safecrlf GIT_CONFIG_VALUE_1=false GIT_CONFIG_KEY_2=core.longpaths GIT_CONFIG_VALUE_2=true npx patch-package expo-camera`. В патче сейчас: auto-zoom ML Kit, потолок ×2,5, плавное движение с постоянной скоростью (`ZOOM_PER_SECOND`), возврат к ×1, если код не прочитан. Нативная правка — нужна пересборка. Проверять глазами: на мелком QR издалека камера должна сама приблизить.

**Важно:** в SDK 58 модули Expo подключаются уже скомпилированными (`local-maven-repo`), и правки их нативных исходников молча не попадают в APK. Поэтому в `package.json` → `expo.autolinking.android.buildFromSource` стоит `expo-camera` — он собирается из исходников. Патчишь другой модуль — добавь его туда же. Проверить, что правка в APK: распаковать `classes*.dex` из APK и поискать строку из патча.

## Генераторы
- `npm run palette` — цвета из `scripts/palette/oklch.mjs` → `src/lib/palette.generated.ts` (проверяет контраст).
- `npm run icons` — все иконки и заставка из глифа в `scripts/icons.mjs` (нужен `@resvg/resvg-js`, уже в devDependencies).
- `npm run db:generate` — миграция из `src/db/schema.ts`; данные — `npx drizzle-kit generate --custom`.
