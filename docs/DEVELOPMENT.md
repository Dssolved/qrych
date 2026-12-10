# Разработка: окружение и решение проблем

Практический справочник: как устроено рабочее место, как запускать, что делать, когда что-то зависло.

## Работа вдвоём
Делают двое: Артём — Android и основная разработка, друг Артёма — iOS-версия для себя. Правила коротко — в `CLAUDE.md` → «Работа вдвоём»; здесь — как это выглядит на деле.
- **Доступ:** приватный репозиторий `Dssolved/qrych`, второй — collaborator. Защита веток на бесплатном плане для приватных репозиториев не включается, поэтому «не коммитить в `main`» — договорённость, а не запрет GitHub.
- **Цикл задачи:** `git fetch` → `git switch -c <задача> origin/main` → коммиты → перед PR `git merge origin/main` (или rebase) → push ветки → PR в `main`. В описании PR: что сделано, что проверить на Android, что на iOS. После слияния ветку удалить. Ветку поверх ещё не слитой ветки после её слияния не переносить rebase-ом на новую базу и не пушить с `--force`: копии её коммитов разойдутся со слитыми, и PR получит конфликты (так было с PR #62 2026-11-17) — либо `git merge origin/main` в ветку, где конфликт решается взятием своей версии файлов, либо делать ветку от `main` уже после слияния.
- **Сколько PR (с 2026-11-08, уточнено 2026-11-11):** один PR на волну ROADMAP, а не на каждую правку: задачи волны — одной веткой, каждая своим коммитом и проверкой, PR — в конце волны. То, что сделано и проверено вместе, идёт одним PR; мелкие правки по ходу докладываются в открытый PR. Отдельный PR — когда куски независимы и их может понадобиться слить или откатить порознь. Документация после установки (CHANGELOG, «Следующая сборка», «Состояние») отдельного PR не получает: коммит идёт в ветку следующей задачи.
- **Основная ветка — `main`** (до 2026-11-16 была `master`). Клон, где она ещё `master`, переводится один раз: `git branch -m master main`, `git fetch origin --prune`, `git branch -u origin/main main`, `git remote set-head origin -a`. Ветки задач от старого `master` переделывать не нужно — PR просто открывается в `main`.
- **Кто сливает:** автор PR, когда CI зелёный и, если правка общего кода заметна на чужой платформе, второй посмотрел. Документация и правки только своей платформы — можно сливать самому.
- **CI** (`.github/workflows/ci.yml`): на каждый PR и пуш в `main` — `npm ci`, typecheck, lint, тесты, `expo-doctor` (без сверки версий со свежими: отставание Expo — только предупреждение, обновляемся пачкой — DECISIONS «Обновления Expo — пачкой») и «миграции совпадают со схемой» (`drizzle-kit generate` не должен создать новый файл — иначе забыли `npm run db:generate`) на Ubuntu. Сборок нет: Android проверяет Артём, iOS — друг, каждый на своём телефоне.
- **Конфликты:** в `docs/` (ROADMAP, DECISIONS, CHANGELOG) обычно оставить обе стороны; `package-lock.json` — не руками, а `npm install` после слияния `package.json`; миграции `drizzle/` — номер должен быть следующим после `main`, при совпадении свою пересоздать (`npm run db:generate`) и поправить список миграций данных бэкапа.
- **Версия приложения** (`app.json` → `version`) общая на обе платформы. Собираешь настоящий QRych (Android или iPhone) из кода, которого нет ни в одной версии, — сначала подними версию: MINOR, если есть новое в приложении, PATCH — если только исправления (подробно — DECISIONS «Версии»). Коммит «Версия X.Y.Z» — в открытой ветке своей волны (нет такой — ветка `release-X.Y.Z` от `main`), собирать из неё, после установки — тег `vX.Y.Z` на этот коммит и строка в CHANGELOG `## X.Y.Z · дата` (выпуск только на одной платформе — с пометкой «iPhone» или «Android»). Номер сборки считается сам.
- **Данные у каждого свои**, на телефоне; синхронизации нет. Для разработки — демо-данные (dev-раздел настроек), не чужие бэкапы.
- **Claude:** общие правила — `CLAUDE.md` (в git), личные — `CLAUDE.local.md` у каждого (в `.gitignore`).

## iOS
Код почти весь общий (TypeScript), но часть пока сделана только под Android:
- **Пуши Kaspi** (`modules/kaspi-notifications`, волна 4) — на iOS невозможны: система не даёт приложению читать чужие уведомления. Что делать вместо этого на iPhone, решает друг.
- **Сканер:** патч `patches/expo-camera…` ускоряет чтение QR только на Android (`buildFromSource` — Android); на iOS сканер стандартный, качество на мятых чеках проверить отдельно.
- **ОФД:** плагин `withOfdCertificates` чинит неполную цепочку сертификатов `oofd.kz` для Android; на iOS плагин не нужен, загрузка чеков работает (проверено на iPhone 2026-11-05).
- **Окна снизу** — системная шторка из `@expo/ui` (нативный модуль, с 2026-11-08): после подтягивания main пересобрать dev-сборку. На iOS это лист SwiftUI; окно поверх окна SwiftUI показывает только вложенным, поэтому второе окно у нас открывается после ухода первого.
- **Клавиатура** — `react-native-keyboard-controller` (нативный модуль, с 2026-11-10): после подтягивания main пересобрать dev-сборку. Поля держит над клавиатурой `KeyboardScrollView`; reanimated `useAnimatedKeyboard` рядом не использовать — слушает те же отступы окна.
- **Плагины только для Android:** `withMaterial3Theme`, `withWindowsCmake`; скрипты `apk*`, `dev`, `scripts/phone.sh` — adb.
- **Сборка iOS:** локально на Mac с Xcode, см. ниже. Без Mac: `eas build --platform ios --profile development` (в `eas.json` профилю `development` тогда стоит добавить `"env": { "APP_VARIANT": "development" }`, и профилей под iOS там пока нет). Установка на свой iPhone: бесплатный Apple ID, сборка живёт 7 дней. Apple Developer ($99/год): профиль на год и TestFlight.
- Найденное при адаптации — в этот раздел: что работает иначе, что пришлось обойти.

### Рабочее место Андрея (друг Артёма, ведёт iOS)
- macOS, Xcode с рантаймом iOS Simulator, CocoaPods, Node 24 через nvm. Expo SDK 58 требует Node 22.13 или новее, на Node 20 CLI не запускается.
- `scripts/` с adb (`npm run dev`, `apk*`, `phone.sh`) здесь не нужны, всё идёт через `npx expo`.

Первая настройка:
```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -downloadPlatform iOS   # рантайм симулятора, 8+ ГБ
brew install cocoapods watchman
nvm install 24 && nvm alias default 24
npm install
```
`npm install` на Mac может переписать `package-lock.json` (пропадают поля `libc`). Такую правку в PR не включать, если `package.json` не менялся.

### Команды
| Команда | Что делает |
| --- | --- |
| `npx expo start` | Только Metro. Для ежедневной работы, когда сборка уже стоит и менялся только JS/TS |
| `npx expo run:ios --device "iPhone 17"` | Debug на симулятор: сборка, установка, Metro |
| `npx expo run:ios --device` | Debug на iPhone. Спросит устройство. Без Metro не работает |
| `npx expo run:ios --device --configuration Release` | Release на iPhone: JS внутри приложения, Mac и Metro не нужны. Собирает тот вариант, что лежит в `ios/`, см. «Два приложения на iPhone» |
| `npx expo prebuild --platform ios --clean` | Пересоздать `ios/` из конфига |

**`expo run:ios` создаёт `ios/`, только если папки нет.** После правки `app.json`, `app.config.ts`, `plugins/` или иконок, а также при смене варианта нужен `prebuild --clean`, иначе правка в сборку не попадёт. Он стирает команду подписи: если `run:ios` не выберет её сам, указать заново в Xcode.

Кнопка Run в Xcode по умолчанию собирает Debug и Metro не запускает. Xcode удобен для подписи и нативных падений, для остального хватает терминала.

### Два приложения на iPhone: QRych и QRych Dev
| | QRych | QRych Dev |
| --- | --- | --- |
| Идентификатор | `kz.qrych.app` | `kz.qrych.app.dev` |
| Сборка | Release: весь код внутри, Mac и Metro не нужны | Debug: код берёт с Metro на Mac |
| Для чего | свои настоящие траты | разработка, тестовые данные |
| Иконка | светлый чек на тёмном | на iPhone красная, на Android светлая |

У каждого приложения своя база. Debug и Release одного приложения встают друг на друга и делят одну базу, поэтому рядом стоят именно два разных приложения.

**Главное правило.** `expo run:ios` собирает то, что лежит в `ios/`, и сам вариант не переключает. Какой вариант там сейчас, видно по имени проекта: `ls ios | grep xcodeproj` покажет `QRych.xcodeproj` или `QRychDev.xcodeproj`. Если там не тот вариант, сначала `prebuild --clean` с нужным `APP_VARIANT`, иначе соберётся не то приложение. Release-команда с `ios/` от Dev соберёт Release QRych Dev, а не QRych.

**Каждый день (QRych Dev уже стоит):**
```bash
APP_VARIANT=development npx expo start
```

**Пересобрать QRych Dev** (новая нативная библиотека, правка `app.json`, `app.config.ts`, `plugins/`, иконок, или после `npm ci` с новыми нативными пакетами):
```bash
APP_VARIANT=development npx expo prebuild --platform ios --clean
APP_VARIANT=development npx expo run:ios --device
```
Первую команду можно пропустить, если `ios/` уже `QRychDev.xcodeproj` и `app.json` / `app.config.ts` / `plugins/` / иконки не менялись.

**Обновить QRych (Release):**
1. В QRych сделать бэкап: при обновлении могут примениться миграции базы.
2. Переключить `ios/` на обычный вариант и собрать Release:
```bash
npx expo prebuild --platform ios --clean
npx expo run:ios --device --configuration Release
```
3. Вернуть `ios/` на Dev, чтобы дальше работать как обычно:
```bash
APP_VARIANT=development npx expo prebuild --platform ios --clean
```
Ставить QRych Dev заново после этого не нужно.

Каждый `prebuild --clean` ставит CocoaPods заново (около минуты), а следующая сборка компилирует нативную часть с нуля. Подпись Xcode при этом может сброситься: тогда `open ios/<проект>.xcworkspace` → Signing & Capabilities → Team. Обе сборки поверх установленных приложений данные не трогают.

База лежит в контейнере данных приложения: `Documents/SQLite/qrych.db`. Контейнер не зависит от сборки, поэтому установка поверх его не трогает, а удаление приложения стирает его вместе с данными.
- Симулятор: `find ~/Library/Developer/CoreSimulator/Devices -name qrych.db`.
- iPhone: Xcode → Window → Devices and Simulators → приложение → Download Container.

### Подпись и установка на iPhone
1. Xcode → Settings → Accounts: добавить Apple ID.
2. `open ios/QRych.xcworkspace` (для Dev `ios/QRychDev.xcworkspace`), синий значок QRych → TARGETS → QRych → Signing & Capabilities: Automatically manage signing, Team со своим именем.
3. Подключить iPhone кабелем, разблокировать, нажать «Доверять». В Window → Devices and Simulators должен появиться телефон.
4. Первая попытка установки открывает в телефоне Настройки → Конфиденциальность и безопасность → Режим разработчика. До неё этой строки нет. Включить, телефон перезагрузится.
5. Запрос `codesign` к связке ключей: пароль входа в Mac и Always Allow. Deny прерывает сборку.
6. На телефоне: Настройки → Основные → VPN и управление устройством → доверять своему профилю.

**7 дней.** Бесплатный профиль живёт неделю (`~/Library/Developer/Xcode/UserData/Provisioning Profiles`), потом приложение перестаёт запускаться. Лечится той же командой сборки поверх установленного, данные остаются. Приложение при этом не удалять. На симуляторе подписи и срока нет. На бесплатном Apple ID на устройстве может быть установлено до 3 своих приложений.

**Связь с Metro.** Телефон ходит к Mac по Wi-Fi, сеть должна быть общей. Кабель Metro не заменяет: аналога `adb reverse` здесь нет. Адрес Mac меняется вместе с сетью: `ipconfig getifaddr en0`, в dev-клиенте Enter URL manually → `http://<адрес>:8081`. Если сеть не пускает: `npx expo start --tunnel`.

### Что встретилось
| Симптом | Причина и что делать |
| --- | --- |
| `Node.js (v20…) is outdated` | Нужен Node 22.13 или новее: `nvm use 24` |
| `xcodebuild requires Xcode` | Выбран Command Line Tools: `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` |
| `No iOS devices available in Simulator.app` | Нет рантайма: `xcodebuild -downloadPlatform iOS` |
| Открылся iPhone Duo | CLI выбрал устройство сам: указать `--device "iPhone 17"` |
| `No development build (…) is installed` после `shift+i` | `shift+i` открывает уже установленное. На новое устройство ставить через `run:ios --device "<имя>"` |
| Экран «Searching for development servers», `couldn't resolve its endpoint` | Это Debug, ему нужен Metro: запустить `npx expo start`, проверить общую сеть, ввести адрес вручную. Для работы без Mac нужен Release |
| `Timed out waiting for all destinations`, поиск телефона по локальной сети | Телефон заблокирован, не подготовлен или выключен Режим разработчика. Подключить кабелем и разблокировать. Если не помогло: Devices and Simulators → Unpair Device и подключить заново |
| Правки видны только после перезапуска, в настройках нет dev-раздела | Debug подключён к Metro от `run:ios --configuration Release`: тот отдаёт `dev=false&hot=false`. Закрыть его через Ctrl+C и запустить `npx expo start` |
| Сильно лагает в Debug | Dev-режим заметно медленнее. Скорость оценивать только в Release |
| В логах `statusBarStyle … deprecated`, `focusItemsInRect` | Системный шум iOS 27, приложение работает. `assets/assets/icon.png … -1002` тоже не мешает запуску, причину пока не разбирали |

## Рабочее место Артёма
- Windows 11, проект в `F:\dev\qrych` (короткий путь обязателен — см. DECISIONS «Проект в F:\dev\qrych»).
- Node 24, JDK 21, Android SDK в `%LOCALAPPDATA%\Android\Sdk` (Android Studio установлен), CMake 3.31.6 в SDK.
- `adb` **не в PATH**: полный путь `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe` (в bash: `"$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"`). Скрипты в `scripts/` находят его сами.
- Телефон: Nothing Phone (1), модель A063, arm64-v8a, экран 1080×2400, подключён по USB с отладкой. Системный язык телефона — английский, поэтому в режиме «как в системе» приложение на английском.
- Python не установлен — вспомогательные скрипты писать на Node.
- Git: `core.autocrlf` даёт CRLF в рабочей копии; `.gitattributes` нормализует в LF. Скрипты, которые ищут текст в файлах, должны сначала делать `.replace(/\r\n/g, '\n')`.
- В окружении включён `NoDefaultCurrentDirectoryInExePath`: cmd не ищет программы в текущей папке, поэтому `gradlew.bat` и подобное вызывать по полному пути (так и сделано в `scripts/android.mjs`).

## Две версии приложения
- **QRych** (`kz.qrych.app`) — настоящие данные пользователя. Ставится только пачкой и только когда пользователь скажет, по шагам «Сборка настоящего QRych» ниже (`npm run apk`, репетиция миграций, установка через `push` + `pm install` — `npm run apk:install` часто виснет). Обновление ставится поверх, данные сохраняются.
- **QRych Dev** (`kz.qrych.app.dev`) — для разработки и тестов, своя база (сейчас история из MM и несколько чеков, см. ROADMAP → «Состояние»). Ставится `npm run apk:dev`; нужно только после нового нативного модуля или изменений `app.json` / `app.config.ts` / `plugins/` / иконок.
- В QRych Dev в настройках есть dev-раздел: **Fill with demo data** (`src/db/demo.ts`), «Add a product · price in two stores» (один товар в двух магазинах по разной цене — страница товара), «Scan for pretend», «Backup alert · dev», «Crash while drawing» и «Pretend migration failed». В настоящем QRych этого раздела нет (`__DEV__`). Палитра одна — «Чернила», шрифт — Onest (сравнение вариантов убрано 2026-11-11).

## Сборка настоящего QRych
Только по просьбе Артёма и пачкой. Так прошли установки 2026-11-04 и 2026-11-08:
1. Ветка с кодом выпуска (открытая ветка волны или `release-X.Y.Z` от свежего `main`), проверки зелёные. Поднять `version` в `app.json` (DECISIONS «Версии») и закоммитить — `npm run apk` не собирает, если есть незакоммиченные правки. Остановить Metro (процессы `node` с `dev.mjs` и `expo … start`).
2. `npm run apk` в фоне (8–9 минут, делает `prebuild --clean` при смене варианта).
3. Артём делает свежий бэкап в настоящем QRych («Сохранить сейчас»). Если в сборке новые миграции — скопировать бэкап с телефона **за пределы репозитория** (`adb pull /sdcard/Documents/QRych/qrych-backup-<дата>.json <временная папка>`; в Git Bash перед командой `MSYS_NO_PATHCONV=1`) и прогнать `node scripts/rehearse-migrations.mjs <путь>`: база в схеме бэкапа → новые миграции → сравнение операций, позиций, сумм по категориям, правил, магазинов и числа строк в каждой таблице (список таблиц — из самой базы). Любое `DIFF` или `NOT LOADED` — не ставить, разбираться; `new table` — только сообщение.
4. Проверить, что патч камеры в APK: строка `easeZoomTo` в `classes*.dex` (раздел «Патчи»).
5. Установка (в Git Bash — с `MSYS_NO_PATHCONV=1`, иначе `/data/local/tmp` превращается в путь Windows): `adb install` часто висит, надёжнее сразу `adb push …/release/app-release.apk /data/local/tmp/qrych.apk` → `adb shell pm install -r /data/local/tmp/qrych.apk` → `adb shell rm /data/local/tmp/qrych.apk`; проверить `dumpsys package kz.qrych.app | grep lastUpdateTime`. 2026-11-09 `pm install` ждал подтверждения на экране телефона (Play Protect) — попросить Артёма подтвердить; сама команда может не вернуться и после установки, верить `lastUpdateTime`. Если `adb` молчит даже на `adb devices` — убить процесс `adb` и `adb start-server`.
6. Тег на собранный коммит: `git tag vX.Y.Z <коммит>`, `git push origin vX.Y.Z`. Android не даст поставить сборку с меньшей версией поверх большей (`INSTALL_FAILED_VERSION_DOWNGRADE`) — так и задумано, данные новой версии под старым кодом не окажутся.
7. Документация в той же ветке: CHANGELOG (`## X.Y.Z · дата`, что вошло), ROADMAP («Следующая сборка» пуста, «Состояние»).

### Ключ подписи
С 0.8.0 (волна 12) настоящий QRych подписан своим ключом Артёма, а не общим debug-ключом шаблона Expo (AUDIT B7, DECISIONS 2026-12-07 «Безопасность»). Ключ и пароль — только у Артёма: в репозиторий, PR и Claude они не попадают. Без ключа `npm run apk` не собирает (иначе тихо подписал бы debug-ключом, и сборка не встала бы поверх); после сборки печатает, чьим ключом подписан APK (`apksigner`; у debug-ключа владелец `CN=Android Debug`). QRych Dev, CI и сборки Андрея остаются на debug-ключе.
1. **Создать ключ (один раз, Артём сам).** В PowerShell: `New-Item -ItemType Directory -Force "$env:USERPROFILE\.qrych"`, потом `keytool -genkeypair -v -keystore "$env:USERPROFILE\.qrych\qrych.keystore" -alias qrych -keyalg RSA -keysize 2048 -validity 10000`. Спросит пароль (у формата PKCS12 пароль ключа и хранилища один) и имя — подойдёт любое, ни на что не влияет.
2. **Сохранить.** Пароль — в менеджер паролей; файл `qrych.keystore` — вторую копию в отдельное место (не в папку проекта). Потеря ключа = обновления больше не встают поверх, только переустановка с бэкапом.
3. **Сказать Gradle**, в `%USERPROFILE%\.gradle\gradle.properties` (файл на компьютере, не в репозитории; пути — с прямыми слешами):
   ```
   QRYCH_UPLOAD_STORE_FILE=C:/Users/<имя>/.qrych/qrych.keystore
   QRYCH_UPLOAD_STORE_PASSWORD=<пароль>
   QRYCH_UPLOAD_KEY_ALIAS=qrych
   QRYCH_UPLOAD_KEY_PASSWORD=<тот же пароль>
   ```
   Читает их `plugins/withReleaseSigning.js`.
4. **Переход (один раз, 0.8.0) — с переустановкой:** Android не ставит APK с другим ключом поверх. Открыть QRych (пуши из очереди переедут в базу) → «Сохранить сейчас» → копия бэкапа вне телефона → проверить, что этот файл восстанавливается в QRych Dev → удалить QRych → поставить новый → «Вернуть из файла» → заново выбрать папку автобэкапа и дать доступ к уведомлениям, включить «Вход по отпечатку», если нужен.

## Ежедневный цикл
```bash
npm run dev     # adb reverse tcp:8081 + Metro; держит проброс порта живым при переподключении USB
```
Открыть QRych Dev сразу на dev-сервере (если он показывает экран ошибки подключения):
```bash
adb shell am start -a android.intent.action.VIEW -d "qrych-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" kz.qrych.app.dev
```
Правки JS/TS прилетают на телефон за секунды (Fast Refresh). Изменения в модулях вне компонентов (например `theme.ts`) иногда требуют полного перезапуска приложения — `am force-stop kz.qrych.app.dev` и команда выше.

Проверки перед коммитом: `npm run typecheck`, `npm run lint`, `npm test`. Lint проверяет и правила проекта (`eslint.config.js`): нажатия через `Tap`, переходы через `openScreen`, цвета из палитры, размеры текста из шкалы. Намеренное исключение — `// eslint-disable-next-line <правило> -- причина` над строкой.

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

**Посмотреть базу QRych Dev** (проверить, что сделала правка, без тапов): скопировать её во временную папку **вне репозитория** — там история из MM и чеки — и открыть через `node:sqlite`; после проверки папку удалить:
```bash
D=<временная папка вне репозитория>; mkdir -p "$D"
for f in qrych.db qrych.db-wal qrych.db-shm; do adb exec-out run-as kz.qrych.app.dev cat files/SQLite/$f > "$D/$f"; done
node -e "const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync(process.argv[1]+'/qrych.db'); console.log(db.prepare('SELECT id, name FROM categories ORDER BY id DESC LIMIT 5').all())" "$D"
```

**Тестовые данные в Dev** называть узнаваемо (латиницей, «QA-…») и удалять только их, сразу после проверки: Артём заводит в Dev и свои тестовые категории, а номер удалённой строки база отдаёт следующей новой. Кириллицу через `adb shell input text` не набрать.

**Prettier в проекте не настроен** — `npx prettier --write` переформатирует файл целиком не по стилю проекта (2026-12-04 пришлось откатывать); формат держит ESLint (`npm run lint`).

## Когда что-то зависло
| Симптом | Что делать |
| --- | --- |
| QRych Dev после повторного открытия (`openapp`, когда он уже запущен) или после переустановки — пустой чёрный или белый экран | В logcat `Couldn't connect to "ws://localhost:8081…"` — пропал проброс порта. `adb reverse tcp:8081 tcp:8081`, `am force-stop kz.qrych.app.dev`, затем `openapp` и подождать до ~50 с: в dev-режиме JS грузится долго; готово, когда в `logcat` есть `Running "main"` |
| QRych Dev: «Failed to connect to localhost:8081» | Metro не запущен или пропал проброс: `npm run dev` (сам восстанавливает `adb reverse`), затем команда открытия выше |
| `curl http://localhost:8081/status` не отвечает, хотя порт занят | Metro завис. Найти процесс на 8081 (`Get-NetTCPConnection -LocalPort 8081`), убить, запустить `npm run dev` заново |
| После остановки фоновой задачи `npm run dev` порт 8081 всё ещё занят | Остался «осиротевший» `node ... expo start` — убить его по PID (см. строку выше) |
| `/status` отвечает, но бандл не собирается (приложение висит на загрузке) | Metro застрял на кэше — обычно после `npm install`/`expo install`. Остановить и запустить `npm run dev -- --clear` |
| В bash `curl localhost:8081` молчит, а Metro жив | Проверять через `127.0.0.1` — `localhost` может уйти в IPv6 |
| `adb devices` висит | Висят старые `adb.exe`: `Get-Process adb \| Stop-Process -Force`, затем `adb start-server`. Если PowerShell отвечает «Access is denied» (2026-12-04) — из Git Bash `taskkill //F //IM adb.exe` |
| Gradle: `llvm-strip` не запускается / ninja CMake падает без причины | Разовый сбой на Windows (файл занят). `scripts/build-apk.mjs` сам повторяет Gradle один раз; если упало дважды — запустить сборку ещё раз |
| Скрипты висят на первом вызове `adb` | Завис adb-сервер (обычно после прерванных команд): перезапустить его, см. строку про `adb devices` |
| Установка висит, а на телефоне окно Google Play Protect «Send app for a security check?» | Установка ждёт ответа в этом окне — его выбирает Артём (это настройка безопасности телефона), после ответа установка продолжается сама. Проверка фокуса: `adb shell dumpsys window | grep mCurrentFocus` → `PlayProtectDialogsActivity` |
| `adb devices` пустой или команды adb молчат, хотя телефон подключён | Завис сервер adb (бывает после долгой сборки). `kill-server` может не помочь — убить все процессы: `Get-Process adb | Stop-Process -Force` (PowerShell), затем `adb start-server` |
| `apk:dev` / `apk:install` собрали APK, но висят на «Performing Streamed Install» | Зависла установка через adb (бывает часто). Перезапустить adb (строка выше) и поставить вручную с таймаутом: `timeout 180 adb install -r android/app/build/outputs/apk/debug/app-debug.apk` (для release — `.../release/app-release.apk`). Надёжнее собирать без `--install` (`node scripts/build-apk.mjs --dev`) и ставить так. Если и так висит — `adb push …/app-release.apk /data/local/tmp/qrych.apk`, затем `adb shell pm install -r /data/local/tmp/qrych.apk` (может не вернуть ответ, но поставить — проверять по `dumpsys package kz.qrych.app | grep lastUpdateTime`) |
| Правки не доходят до QRych Dev, хотя Metro работает, а Dev переподключён; после перезапуска Dev в логе `Android Bundled … (1 module)` — Metro отдаёт кэш (2026-12-10, после нового экрана и компонента) | Остановить Metro (процесс на 8081), запустить с очисткой кэша: `node scripts/dev.mjs --clear`, затем перезапустить Dev ссылкой dev-клиента; в логе должно быть `Android Bundled … (2000+ modules)` |
| QRych Dev показывает старый вид, правки «не доходят» (2026-12-07: после остановки и нового запуска Metro приложение осталось на прежнем бандле, Fast Refresh молчал) | Перезапустить QRych Dev на новый Metro: `adb reverse tcp:8081 tcp:8081`, `am force-stop kz.qrych.app.dev`, ссылка dev-клиента `am start -a android.intent.action.VIEW -d "qrych-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" kz.qrych.app.dev`; в выводе Metro должно появиться `Android Bundled`. Делать это каждый раз после нового `npm run dev`, прежде чем просить Артёма проверить |
| В QRych Dev красный экран «Cannot find native module …» | JS уже использует новый нативный модуль, а на телефоне старая сборка (Fast Refresh успел прислать код до пересборки). Пройдёт после установки новой сборки |
| Правка нативного кода модуля Expo (патч) не работает | Модуль подключён уже скомпилированным; добавить его в `expo.autolinking.android.buildFromSource` в `package.json` (см. «Патчи») |
| Gradle: `Filename longer than 260 characters` | Нет CMake 3.31+ в SDK или проект не в коротком пути |

Сборки идут 5–8 минут — запускать в фоне. `scripts/build-apk.mjs` при смене варианта (release ↔ dev) делает `prebuild --clean`.
**Перед нативной сборкой останавливать Metro** (и запускать после): пересоздание `android/` и Gradle генерируют тысячи файловых событий, Metro от этого зависает. Остановить: процессы `node` с `scripts/dev.mjs` и `expo/bin/cli start` в командной строке (`Get-CimInstance Win32_Process -Filter "Name='node.exe'"`).

## Облачная сессия (Claude Code в облаке)
**Сейчас не используется:** у Артёма кредиты облака закончились 2026-11-08, код делается локально. Раздел остаётся на случай, если вернёмся.

Код можно отдавать облачной сессии на `Dssolved/qrych` (приватный репозиторий, Claude GitHub App установлен на него). Она не видит телефон: проверку, выбор вариантов, сборку и установку делает локальная сессия.
- **Задание** — самодостаточное: файлы, правила проекта (i18n, палитра, шкала, `Tap`, `openScreen`, без новых нативных пакетов), что сделать по пунктам, что я вижу на телефоне (размеры, отступы в dp, что с чем не выровнено), «готово, когда» (typecheck / lint / test, ветка, PR, ROADMAP/DECISIONS). Вкусовое — 2–3 варианта на временном dev-переключателе в настройках QRych Dev, потом лишнее убирается.
- **Ветка** — новая от свежего `origin/main` на каждую задачу, свой PR; сливает не облако. Подписку на события PR не включать. Облако не видит `CLAUDE.local.md` — нужное из него переносить в задание.
- **Результат** приходит только веткой/PR (облако не отвечает в эту сессию): `git fetch`, ветку локально, typecheck / lint / test, Metro → QRych Dev, проверка на телефоне; найденное — следующим сообщением в облако или мелкой правкой здесь.
- **Не отдавать в облако личные данные** (экспорт MM, бэкапы): формат описать словами, тесты — на синтетических данных; настоящий файл прогонять здесь, локально.
- **Подвохи, которые уже ловили:** React Compiler включён (`app.json` → `reactCompiler`): обычный вызов чтения из базы в теле компонента он запоминает, пока аргументы те же, и свежие данные не видны (отмена во «Входящих» не видела только что записанную покупку) — читать из базы только через `useDbQuery`; в запросе drizzle к одной таблице колонки пишутся без имени таблицы, поэтому во вложенном `sql`(SELECT …)`` имена таблиц — явно; `uiautomator dump` и пути `/sdcard` в Git Bash — с `MSYS_NO_PATHCONV=1`, нижние шторки (`@expo/ui`) в дамп не попадают — тап по координатам со скриншота; QRych Dev иногда перестаёт подхватывать правки на лету — `am force-stop` и открыть заново; `File.copy` в expo-file-system асинхронный (без `await` копия пустая); `PanResponder` в capture-фазе: `x0` ещё 0; layout-анимации Reanimated не срабатывают для отложенного рендера; системные окна выбора файла/папки на телефоне проходит Артём, не adb.
- Слияние: если ветка отстала от `main` только документацией — `git merge origin/main` в ветку, конфликты в ROADMAP/DECISIONS — оставить обе стороны.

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
- **Без чека в руках:** в QRych Dev, настройки → dev → «Scan for pretend» (ОФД сразу / через 4 с / никогда / незнакомый ОФД) — камера сама «ловит» чек через секунду, дальше весь путь как у настоящего. После правок в `src/db` перезапускать Dev целиком (`am force-stop kz.qrych.app.dev`, затем `openapp`): горячая перезагрузка может оставить экранам разные копии модуля.
- API: `https://consumer.oofd.kz/api/consumer-proxy/api/tickets/get-by-url?f=..&i=..&s=..&t=..` (параметры из QR как есть).
- Сервер не отдаёт промежуточный сертификат GoGetSSL: в Node запрос делать с `ca: [...tls.rootCertificates, <сертификаты из assets/certs>]` через `node:https`, иначе `UNABLE_TO_GET_ISSUER_CERT`. В приложении это решено плагином `withOfdCertificates`.
- **Сертификат oofd.** С версии после 0.10.0 недостающий промежуточный приложение докачивает само (`modules/missing-intermediate`, DECISIONS 2026-12-09); проверка в QRych Dev — dev-настройки → «Missing intermediate · badssl» (`HTTP 200` — работает). Если всё же чеки oofd на Android перестали грузиться, а в браузере открываются, и на экране чека «ОФД сменил сертификат…»: значит, не удалось и докачать (адрес «CA Issuers» недоступен или его нет). Так было 2026-11-29 до модуля: «GoGetSSL RSA DV SSL CA 2» вместо «GoGetSSL RSA DV CA». Запасной путь — вшить промежуточный. Проверить: `echo | openssl s_client -connect consumer.oofd.kz:443 -servername consumer.oofd.kz | openssl x509 -noout -issuer -ext authorityInfoAccess`; скачать промежуточный по адресу «CA Issuers», перевести в PEM (`openssl x509 -inform DER -in x.crt -out x.pem`), проверить, что он сам по себе держит сертификат сервера (`openssl verify -partial_chain -CAfile x.pem leaf.pem` → `OK`), положить в `assets/certs/` и добавить имя в `CERTS` плагина. Старые не убирать. Нужна пересборка QRych Dev и настоящего QRych; застрявшие чеки после установки перепроверятся сами. Полный текст ошибки чека — в базе QRych Dev (`last_error`): `adb exec-out run-as kz.qrych.app.dev cat files/SQLite/qrych.db` (вместе с `-wal`), прочитать `node:sqlite`.
- Тестовый чек Small (работает): `http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842`. Его ответ — фикстура `src/lib/__fixtures__/oofd-small.json`.
- Чек Magnum (не работает, `500 INTERNAL_ERROR`): `https://consumer.oofd.kz/?i=1097876&f=010100805135&s=9423.00&t=20261031T112507`. 2026-11-01 чек отсканирован в QRych Dev — ссылка из QR **в точности та же**, опечатки не было; ОФД всё ещё отвечает 500 через ~28 часов после покупки. Значит, сбой на стороне ОФД/кассы, не наш. Версии: касса Magnum ещё не передала чек в ОФД (автономный режим, до 72 часов) или чек этой кассы ОФД не отдаёт вовсе. Приложение держит такой чек в «ожидании» и перепроверяет само. Если через 3+ дня всё ещё 500 — проверить ссылку в браузере на consumer.oofd.kz и, если и там ошибка, такие чеки вводить вручную (разделение по категориям).
- **consumer.kofd.kz (kOFD, QMobile):** `https://cabinet.kofd.kz/api/tickets?registrationNumber=<f>&ticketNumber=<i>&ticketDate=<yyyy-MM-dd>` — обычный `curl`, сертификаты в порядке. `found: 0` — чека в ОФД ещё нет. Синтетический пример — `src/lib/__fixtures__/kofd-synthetic.json`.
- **consumer.wofd.kz (WOFD, Smartcontract):** `https://cabinet.wofd.kz/api/tickets?registrationNumber=<f>&ticketNumber=<i>&ticketDate=<yyyy-MM-dd>` — как у kOFD, но ответ без обёртки: `{found, ticket, ticketUrl}`; `found: 0` — чека ещё нет. Синтетический пример — `src/lib/__fixtures__/wofd-synthetic.json`. Адрес запроса нашёлся по вкладке «Сеть» страницы чека во встроенном браузере.
- **ofd1.kz (Транстелеком):** `https://ofd1.kz/t?i=..&f=..&s=..&t=..` отдаёт страницу с reCAPTCHA. С компьютера чек виден, только если пройти проверку в браузере; блок чека — `#ticket_container`. Разметка — в `src/lib/ofdTtc.ts`, синтетический пример — `src/lib/__fixtures__/ttc-synthetic.html` (настоящие чеки в репозиторий не класть).

## Замер раскладки позиций
`node scripts/eval-autocat.mjs <путь к qrych-backup-….json> [--all]` — что сказали бы Нацкаталог, словарь и правила о каждой позиции чека и как это сходится с разметкой руками (выбрано у позиции или выученное правило товара); по магазинам и список промахов; `--store <часть названия>` — все позиции этих магазинов. Каждая позиция считается «как впервые»: её собственные правила товара — это ответ, на время угадывания они отложены, а правила других товаров учат «похожих». Бэкап QRych Dev лежит в `Documents/QRych dev/` на телефоне (`adb pull`), настоящего — в `Documents/QRych/`. Гоняет тот же код, что приложение (`src/lib/itemGuess.ts`, без Metro — Node сам снимает типы). Бэкап — копия **вне репозитория** (как для репетиции миграций), вывод — только в консоль: там названия покупок, в PR и задания не переносить. Цифры до и после правки словаря сравниваются на одном и том же бэкапе. Трудные названия для тестов — синтетика в `src/lib/autocatHard.test.ts` (`it.fails` — то, что словарь пока путает).

## Патчи (patch-package)
`patches/expo-camera+58.0.14.patch` включает в сканере auto-zoom ML Kit (`ZoomSuggestionOptions`): если QR в кадре, но слишком мелкий, ML Kit подсказывает зум, и камера плавно (~0,3 с) приближает — как встроенный сканер. Expo этого не включает сам. Патч применяется на `npm install` (`postinstall`). После обновления expo-camera: проверить, что патч применился (`npx patch-package` ругнётся, если нет), при необходимости поправить файлы в `node_modules/expo-camera/android/...` и пересоздать: `npx patch-package expo-camera`. На Windows patch-package падает, пока в `node_modules/expo-camera/android/` лежит `build/` от прошлой сборки (длинные пути) и из-за CRLF: сначала `rm -rf node_modules/expo-camera/android/build node_modules/expo-camera/android/.cxx`, затем `GIT_CONFIG_COUNT=3 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false GIT_CONFIG_KEY_1=core.safecrlf GIT_CONFIG_VALUE_1=false GIT_CONFIG_KEY_2=core.longpaths GIT_CONFIG_VALUE_2=true npx patch-package expo-camera`. В патче сейчас: auto-zoom ML Kit, потолок ×2,5, плавное движение с постоянной скоростью (`ZOOM_PER_SECOND`), возврат к ×1, если код не прочитан. Нативная правка — нужна пересборка. Проверять глазами: на мелком QR издалека камера должна сама приблизить.

**Важно:** в SDK 58 модули Expo подключаются уже скомпилированными (`local-maven-repo`), и правки их нативных исходников молча не попадают в APK. Поэтому в `package.json` → `expo.autolinking.android.buildFromSource` стоит `expo-camera` — он собирается из исходников. Патчишь другой модуль — добавь его туда же. Проверить, что правка в APK: распаковать `classes*.dex` из APK и поискать строку из патча.

## Генераторы
- `npm run palette` — цвета из `scripts/palette/oklch.mjs` → `src/lib/palette.generated.ts` (проверяет контраст).
- `npm run icons` — все иконки и заставка из глифа в `scripts/icons.mjs` (нужен `@resvg/resvg-js`, уже в devDependencies).
- `npm run db:generate` — миграция из `src/db/schema.ts`; данные — `npx drizzle-kit generate --custom`. **Проверить SQL глазами:** если в той же миграции создаётся таблица, на которую ссылается новая колонка, drizzle-kit 0.31 теряет `ON DELETE …` в `ALTER TABLE … REFERENCES` (в снимке оно есть) — дописать руками (так было с 0021, `accounts`).
- **Новый экран в `src/app/` — typecheck ругается на его путь** (`'"/account"' is not assignable…`): типы маршрутов (`.expo/types/router.d.ts`) Metro на лету не пересобирает. Остановить Metro (процесс на порту 8081 — `Get-NetTCPConnection -LocalPort 8081`, затем `taskkill //F //PID <pid> //T`), удалить `.expo/types/router.d.ts`, `npm run dev` заново — после старта typecheck чистый. В CI этого нет: там `.expo` нет, пути не проверяются.
