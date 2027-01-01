# SubsMarket Design System

Актуальная основа интерфейса SubsMarket 3.0. Источник значений —
`frontend/src/styles/tokens.css`.
Документ фиксирует действующие визуальные правила, токены, компоненты и паттерны
поведения и оставляет свободу для композиции внутри общих ролей.

## 1. Эталон ремесла и продуктовые принципы

Интерфейс строится по стандарту нативного iOS / Telegram Mini App минимализма
(Stageshow & Benji Taylor Craft): экран считывается как цельный продукт, где
каждый элемент и переход имеют функциональную причину.

- **Запрет пяти пороков AI-дизайна**:
  - **Too much** — не смешивать статусы, теги и пояснения в одной строке;
    разгружать шапки карточек.
  - **Wireframe** — не оставлять серые безжизненные заготовки вместо реальной
    иерархии.
  - **Boxed** — сохранять воздух, не зажимать блоки лишними рамками и тесными
    контейнерами.
  - **Flat** — в карточке один ведущий акцент (цена и действие), метаданные
    приглушены (`--app-muted`).
  - **AI Slop** — никаких случайных фиолетовых градиентов, неоновых свечений,
    эмодзи-спама и декоративных бейджей «New ✨».
- **Бюджет внимания**: максимум 3–5 смысловых полей на карточку; даты без
  скобочных дублей в одной строке.
- **Честность данных**: дизайн не обещает функций, которых нет в продукте
  (SubsMarket не принимает переводы между людьми и не гарантирует передачу
  доступа; реквизиты раскрываются только после подтверждения доступа в семье
  или подтверждения сделки в ГБ).
- **Эталон композиции**: экран «Мои»
  (`frontend/src/screens/MyFamiliesScreen.tsx`) и карточки витрины
  (`frontend/src/components/ListingCard.tsx`).

## 2. Цвета, темы и интеграция с Telegram

### Базовая палитра (Deep Obsidian Charcoal)

По умолчанию приложение работает в тёмной теме (`tma-dark` / `data-theme="dark"`).
Светлая тема (`tma-light` / `data-theme="light"`) включается для локального
предпросмотра через `?theme=light` в DEV-режиме
(`frontend/src/telegram.ts`).

| Токен | Тёмная (по умолчанию) | Светлая (`?theme=light`) | Роль |
| --- | --- | --- | --- |
| `--app-bg` | `#08080a` | `#f2f2f7` | Основной холст экрана |
| `--app-surface` | `#1c1c1e` | `#ffffff` | Карточки и групповые блоки |
| `--app-secondary-bg` | `#2c2c2e` | `#e5e5ea` | Поля, чипы, вторичные кнопки |
| `--app-surface-inset` | `#131315` | `#f2f2f7` | Подвал карточек, треки свитчеров, inset-группы |
| `--app-text` | `#f5f5f7` | `#1c1c1e` | Основной текст и заголовки |
| `--app-muted` | `#98989f` | `#6e6e73` | Метаданные и подписи |
| `--app-placeholder` | `#8e8e93` | `#6e6e73` | Плейсхолдеры ввода |
| `--app-accent` | `#f5f5f7` | `#1c1c1e` | Заливка контрастной основной кнопки |
| `--app-accent-text` | `#1c1c1e` | `#ffffff` | Текст на `--app-accent` |
| `--app-border` | `#38383a` | `#d1d1d6` | Обычные разделители |
| `--app-border-strong` | `#8e8e93` | `#8e8e93` | Усиленные контуры (`prefers-contrast`) |
| `--app-info` / `-soft` | `#64d2ff` / `#08264a` | `#007aff` / `#e4f0ff` | Статус ожидания/инфо |
| `--app-success` / `-soft` | `#30d158` / `#193822` | `#248a3d` / `#e4f5e8` | Свободные слоты, успех, подтверждение |
| `--app-warning` / `-soft` | `#ffd60a` / `#3b3211` | `#9a6700` / `#fff4cc` | Ожидающие действия и таймеры |
| `--app-danger` / `-soft` | `#ff453a` / `#45201f` | `#d70015` / `#ffe5e7` | Ошибки, просрочка, удаление |
| `--app-raspberry` / `-soft` | `#ff375f` / `#4a1b2a` | `#ff2d55` / `#ffe5ec` | Бейджи навигации, отказы, срочные баннеры |

### Материалы, аура и палитры предпросмотра

- Функциональные полупрозрачные материалы: `--app-control-material` (`rgb(44 44 46 / 76%)`
  в тёмной, `rgb(255 255 255 / 76%)` в светлой), `--app-nav-material`, активная
  капсула сегмента (`--app-nav-active`, `--app-nav-active-shadow`).
- Тихие акценты 4 категорий используются только на иконках категорий (без цветного
  фона плиток): `--app-category-tariff`, `--app-category-subscription`,
  `--app-category-gigabytes`, `--app-category-accounts`.
- Альтернативные палитры в `tokens.css` через query-параметр (`main.tsx`):
  - `?palette=classic` — прежний угольный фон (`--app-bg: #0f0f10`, `--app-surface-inset: #151516`);
  - `?palette=oled` — чистый чёрный (`--app-bg: #000000`, `--app-surface-inset: #141416`).
- **Интеграция с Telegram WebApp**: `applyTelegramTheme()` передаёт `--app-bg` и
  `--app-surface` оболочке Telegram (`setHeaderColor`, `setBackgroundColor`,
  `setBottomBarColor`); пользовательские `themeParams` подставляются в `--app-*`
  только когда клиент Telegram находится в тёмной схеме (`colorScheme === "dark"`)
  и активна тёмная тема.

## 3. Типографика, ритм и геометрия

### Типографика

Системный стек SF без локальной встройки шрифтов:
`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "SF Pro", system-ui, sans-serif`
(моноширинный стек `--app-font-mono`: `"SF Mono", SFMono-Regular, ui-monospace, monospace`)
с `font-optical-sizing: auto`, `font-synthesis: none` и `-webkit-font-smoothing: antialiased`.

| Токен роли | Размер (`rem` при 16 px) | Line-height | Вес | Назначение |
| --- | --- | --- | --- | --- |
| `--app-size-hero` | `48 px` (`3rem`) | `1.08` | `600` / `700` | Hero-суммы ввода и крупные счётчики |
| `--app-size-screen` | `28 px` (`1.75rem`) | `1.21` | `600` (`-0.018em`) | Заголовки экранов |
| `--app-size-section` | `22 px` (`1.375rem`) | `1.27` | `600` (`-0.01em`) | Названия разделов и счётчики |
| `--app-size-card` / `body` | `17 px` (`1.0625rem`) | `1.3` | `600` / `400` | Заголовки карточек, цены, основной текст |
| `--app-size-input` | `16 px` (`1rem`) | `1.25` | `400` | Полноразмерные поля ввода и textarea (без zoom на iOS) |
| `--app-size-caption` | `15 px` (`0.9375rem`) | `1.33` | `400` / `500` / `600` | Пояснения, табы сегментов, кнопки |
| `--app-size-label` | `13 px` (`0.8125rem`) | `1.38` | `400` / `500` / `600` | Метаинформация, подписи футеров, чипы, компактные капсулы |
| `--app-size-micro` | `11 px` (`0.6875rem`) | `1.15` | `500` / `600` | Бейджи счётчиков, подписи вкладок дока, микро-теги |

- Тонкие начертания (`< 400`) не используются.
- **Табличные цифры (`font-variant-numeric: tabular-nums`)** обязательны для
  всех цен, дат, таймеров, счётчиков мест/заявок, ячеек календаря и инвайт-кодов
  (`frontend/src/styles/screens-typography.css`).
- Цены не переносятся (`white-space: nowrap`), заголовки карточек обрезаются
  в пределах своей колонки (`text-overflow: ellipsis`).

### Отступы, сетка и скругления

- **Ширина колонки и поля**: `--app-page-width: 480px`, боковые поля `16 px` с
  учётом безопасных зон Telegram (`--app-inset-top/right/bottom/left`).
- **Шкала отступов (`tokens.css`)**: `4, 8, 12, 16, 20, 24, 32 px`.
  Канонический ритм лент и шапок фильтрации — `10 px` (между карточками,
  внутренний зазор панелей в «Мои» и «Заявки»); шаг между блоками форм — `20 px`,
  внутри группы — `8–10 px`.
- **Радиусы**: токены `12 / 16 / 24 / 32 / 999 px` (`--app-radius-sm..pill`).
  Товарные и архивные карточки (`.sm-listing`, `.my-expandable-card`,
  `.my-trade-request`) используют `20 px` и `corner-shape: round`; Bento-плитки
  категорий — `18 px`; поля ввода — `16 px`; кнопки, сегмент-контролы и чипы —
  капсула `999 px`.
- **Концентрическая геометрия шторок (`screens-family-settings.css`)**:
  верхние углы bottom-sheet `26 px`, вложенные группы `R_outer = 22px`,
  внутренний отступ `12px`, капсулы контролов `R_inner = 10px`, слайдер внутри
  контрола `R_glider = 8px`.
- **Сенсорные зоны и zoom-lock**: `--app-touch-min: 44px`, шрифт полей ввода
  минимум `16 px` (`1rem`), в `frontend/index.html` зафиксирован
  `maximum-scale=1.0, user-scalable=no, viewport-fit=cover`.

## 4. Иконография, брендинг и аватары

- **Системные иконки**: исключительно через
  `frontend/src/components/SystemSymbol.tsx`
  на базе `@iconify/react` и `@iconify-icons/solar` (единый словарь имён с
  префиксами вроде `square.grid.2x2`, `person.2.duotone`, `chevron.backward`).
- **Логотипы сервисов**:
  `frontend/src/components/branding/ServiceLogo.tsx`
  и карта брендов `serviceBranding.ts` (локальные ассеты `/brand-assets/*`,
  `/google-g.svg`, `/microsoft-365.svg`, Simple Icons, монограммы и
  `CategoryGlyph`). Монохромные логотипы (`[data-monochrome="true"]` /
  `[data-monochrome-source="dark"]`) автоматически инвертируются в тёмной теме
  (`brightness(0) invert(1)`) и затемняются в светлой (`brightness(0)`).
- **Аватары и присутствие**:
  `frontend/src/components/UserAvatar.tsx`
  показывает `photo_url` или инициал поверх одного из 12 детерминированных
  radial-mesh градиентов. В `DEV`-режиме
  `frontend/src/components/ListingAuthor.tsx`
  отображает точку присутствия `.sm-market-owner-presence` (`online`/`offline`)
  для визуальной проверки; на карточках витрины нет бейджей верификации —
  статус «Проверенный» (`is_trusted_organizer`) показывается только в
  `ProfileScreen`.

## 5. Навигация и контролы

### Нижняя навигация (`BottomNav.tsx`)

Верхний уровень состоит из 4 постоянных разделов: **Маркет**, **Мои**,
**Заявки**, **Создать**. Поддерживаются два стиля переключения через
`?nav=spotify|classic` или панель разработчика:

1. **Spotify-бар (по умолчанию, `market-spotify-nav.css`)**: полноширинный
   4-колоночный блок (`subs-dock--spotify`, `grid-template-columns: repeat(4, 1fr)`),
   плавающий над градиентной подложкой с `backdrop-filter: blur(16px) saturate(140%)`
   и CSS `mask-image`. Высота трека `min-height: 56px`, иконки `26px`, видимые
   подписи `11px` под иконками и счётчики `--app-raspberry` (`9+`).
2. **Классический 3+1 dock (`?nav=classic`, `market-cards-nav.css` + `ios27-layout.css`)**:
   плавающая капсула с 3 табами (`56 px` в дефолтном `ios27=on`, `64 px` при
   `?ios27=off`, `68 px` при `?hig=on`) и отдельная круглая кнопка «Создать»
   (`52 px` / `56 px` / `64 px`), с `corner-shape: round`, градиентным нижним
   scrim (`--app-nav-fade-height`) и визуально скрытыми подписями (кроме `?hig=on`).

### Сегментные переключатели и свайпы

Все основные переключатели используют общую геометрию трека
(`--app-segment-gap: 4px`, `--app-segment-padding: 4px`), скользящую капсулу
шириной `(100% - 2 * padding - (N - 1) * gap) / N` со сдвигом `width + gap` и
нативный тач-жест перетаскивания через
`frontend/src/hooks/useSegmentSwitchSwipe.ts`:

- `ProductScopeSwitch` в «Мои»: **Подписки / Аккаунты / ГБ** (`3` сегмента).
- `ProductScopeSwitch` в «Заявки»: **Входящие / Исходящие** (`2` сегмента).
- `sm-market-family-type-switch` в каталоге Маркета: **Подписки / Тарифы** (`2` сегмента).
- `.create-segment` на шаге «Выплата»: выбор банка и типа чата.

### Примитивы, точная геометрия и наложение слоёв

- **Кнопки (`ui.tsx`, `ui.css`)**: `ui-button-primary` (`--app-accent`),
  `ui-button-secondary` (`--app-secondary-bg`), `ui-button-tactile` / `btn-tactile`
  (скульптурный градиент глубины с внутренним бликом для step-wise действий),
  `ui-button-tertiary`. По умолчанию всегда `type="button"`.
- **iOS / xAI-тумблер (`.create-switch`)**: строго `44×24px` (сброс глобального
  `min-height` через `24px !important`), бегунок `20×20px` со сдвигом
  `translateX(20px)`, монохромная объёмная шкала без цветной заливки.
- **Индикаторы мест (`.sm-capacity-dot`)**: векторные круги SVG `8×8px`
  (`<circle cx="4" cy="4" r="4">`): свободные места — `--app-success` (`opacity: 1`),
  занятые — приглушённые `--app-muted` (`opacity: 0.35`). При вместимости `> 8`
  выводится компактный числовой счётчик `free/capacity`.
- **Кнопка «Наверх» (`ScrollToTopButton.tsx`)**: парящая стеклянная капсула
  высотой `40px` (`--app-control-material`, `blur(24px) saturate(180%)`),
  появляющаяся у нижнего края длинной ленты с spring-переходом.
- **Toast-уведомления (`sileo` + `screens-sileo.css`)**: рендерятся сверху по
  центру (`position="top-center"`) в тёмной капсуле `#222226` в стиле Dynamic
  Island с цветной иконкой статуса и высокой контрастностью описания.
- **Нативные контролы Telegram (`telegram.ts`, `useTelegramAppEffects.ts`)**:
  - `BackButton` скрыт на корневом «Маркете» и активен на вложенных экранах,
    шагах мастера и деталях.
  - `MainButton` активируется внутри Telegram WebView (`canUseTelegramMainButton()`)
    на шагах `CreateFamilyScreen`, в `FamilyCreatedScreen` и ключевых сценариях
    `FamilyDetailsScreen`; в обычном браузере и E2E вместо него показывается
    встроенная DOM-кнопка.
  - Деструктивные действия подтверждаются через `showTelegramConfirm`.

## 6. Карточки и архитектура ключевых экранов

### Карточки четырёх категорий (`ListingCard.tsx`)

Единый корпус `.sm-listing` (скругление `20px`, `corner-shape: round`,
верхняя сетка `40px 1fr minmax(72px, max-content)`, нижняя полоса `.sm-listing-footer`
высотой `42px` на фоне `--app-surface-inset` от края до края).

| Адаптер | Заголовок / подзаголовок | Цена и единица | Правая часть футера |
| --- | --- | --- | --- |
| `FamilyListingCard` (Подписки) | сервис / «Семейная подписка» | доля / `в месяц` или `в год` | SVG-точки мест либо статус заявки |
| `FamilyListingCard` (Тарифы) | название тарифа / «Семейный тариф» | доля / `в месяц` или `в год` | SVG-точки мест либо статус заявки |
| `GigabytesListingCard` (`per_gb` / `bundle`) | оператор / `до {max_gb} ГБ` или `{max_gb} ГБ` | за `1 ГБ` или `за пакет` | `Действует N дней` на витрине / статус в «Мои» |
| `AccountListingCard` | тариф из каталога / «Подписка» | итоговая сумма | `На свой аккаунт` или `Готовый аккаунт` / статус в «Мои» |

### Шапка экрана

Одна строка на всех экранах (`ScreenHeader.tsx`, `screens-header.css`):

- заголовок слева, `--app-size-screen`; справа одинаковые круглые действия
  `HeaderButton` 40×40px с зоной нажатия 44px; вкладки — строкой ниже;
- заголовок, который не помещается рядом с действиями, сам уменьшается до
  `--app-size-section`: это зависит от шрифта телефона, а не только от ширины;
- все фильтры экрана собраны в одну кнопку `HeaderFilterButton`: она
  подсвечена, пока что-то выбрано, и называет выбор для скринридера;
- в каталогах поиск раскрывается из круглой кнопки (`CatalogHeader.tsx`);
- счётчик стоит в активной вкладке (`SegmentCount`), без вкладок — у заголовка;
  отдельной строки «название раздела + чипы» нет;
- внутри Telegram стрелки нет: назад ведёт его кнопка (`useTelegramBackButton`).
  Стрелка остаётся только там, где этой кнопки нет (`canUseTelegramBackButton`).

### Основные экраны

1. **Маркет (`SearchScreen.tsx`, `MarketHomeView.tsx`, `MarketCatalogView.tsx`)**:
   - Сворачивающаяся при скролле шапка с кнопкой входа в свой профиль и строкой
     поиска (typing-плейсхолдер + прямое открытие семьи по 6-значному инвайт-коду).
   - Свайп-карусель баннеров действий (`MarketBannerCarousel`) с 5 смысловыми
     тонами (`info`, `warning`, `danger`, `success`, `raspberry`) и периферийной
     подсветкой экрана `ScreenEventPulse` (отключается при `prefers-reduced-transparency`).
   - 2×2 Bento-сетка категорий `Ios27CategoryMenu` (`ios27-category-menu.css`):
     плитки `92px` (`18px` радиус, микро-шум + градиент) с duotone-иконкой,
     подзаголовком и перекрывающимся стеком из 3 логотипов брендов (`BentoLogoStack`).
     Legacy-группировка доступна через `?menu=classic`.
   - Лента «Популярное сейчас» с цикличным фильтром и доводкой карточек при
     остановке скролла; каталоги подписок и тарифов со свайпом вкладок,
     категория и порядок — в фильтре шапки.
2. **Мои (`MyFamiliesScreen.tsx`) — эталон UI**:
   - 3-табовый свайп-переключатель (`Семьи / Аккаунты / ГБ`) со счётчиком
     в активной вкладке; тип, роль и статус — в фильтре шапки.
   - Контекстная кнопка в правом углу шапки (`MyScreenContextAction`):
     календарь платежей на HeroUI с логотипами и точкой `.context-action-dot`
     для подписок; история заказов и архив объявлений для аккаунтов/ГБ.
   - Карточки семей (`MyFamilyWorkspaceCard`) сразу открывают детальный экран
     `FamilyDetailsScreen`; карточки аккаунтов и ГБ раскрываются инлайн
     (`.my-expandable-card`).
3. **Заявки (`ActionsScreen.tsx`, `ActionsArchiveDrawer.tsx`)**:
   - Верхний свайп-переключатель **Входящие / Исходящие**.
   - Фильтрация по категории (`Все / Подписки / Аккаунты / ГБ`) и статусу
     (`Все статусы / Ожидают / Завершенные`) — в фильтре шапки.
   - Карточки сделок с круговым SVG-таймером (`useRequestTimeRemaining.tsx`),
     пошаговым лотком действий (`is-deal-resolution`) и шторкой Архива в шапке
     (календарь, фильтры «Все / Успешные / Отклонённые», повторная заявка).
4. **Создать (`CreateHome.tsx`, `CreateFamilyScreen.tsx`, `FamilyCreatedScreen.tsx`)**:
   - Хаб `CreateHome`: умный поиск (`parseSmartCreateQuery`), зеркальная
     2×2 Bento-сетка со счётчиком черновиков, горизонтальный свайп-рейл
     «Повторить / Недавние» и незавершённые черновики.
   - Мастер создания семьи: 3 шага без переключателя типа (тип выбирается сразу
     плиткой категории или оператором). Шаг 1 — iOS-сетка иконок `4×N` с табами
     категорий; шаг 2 — живая карточка-превью, крупная сумма `48px` и группа
     строк; шаг 3 — закреплённая карточка сверху, поэтапное раскрытие (банк →
     телефон → имя → чат → видимость), сворачивание реквизитов, `(!)`-подсказки
     и тумблер видимости. Нижние 3 прогресс-бара, где третий заполняется по третям.
   - Подтверждение создания `FamilyCreatedScreen`: двухорбитный лоадер
     (`CreatedLoadingStage`) поверх размытой подложки, затем receipt-карточка с
     6-значным инвайт-кодом и подключением чата.
5. **Детали семьи и Профиль (`FamilyDetailsScreen.tsx`, `FamilySettingsDrawer.tsx`, `ProfileScreen.tsx`)**:
   - Глубокий push-переход iOS (`.nav-push-underlay.is-pushed` + `.family-nav-push-layer`)
     и концентрическая шторка настроек семьи со свайпом закрытия.
   - `ProfileScreen` (режимы `me` / `public` + предпросмотр глазами других):
     сворачивающийся атмосферный Hero-экран, Bento-блок доверия
     (`ProfileTrustBento`), редактируемое био, шторки настроек/реквизитов и
     3-табовый свайп-дек активных предложений.

## 7. Состояния, клавиатура и доступность

- **Загрузка и ошибки**: пропорциональные скелетоны (`skeleton.tsx`,
  `screens-loaders.css`) и спиннер `.sm-spinner` вместо ложных пустых списков;
  `.ui-feedback` / `.sm-market-empty` с кнопкой повтора, сброса или создания.
- **Клавиатура и viewport**: при уменьшении видимой области больше чем на
  `120 px` во время ввода (`telegram.ts`) выставляется `data-keyboard-open` на
  `<html>`, нижняя навигация скрывается (как classic, так и `spotify`), высота
  скролла ограничивается `--app-keyboard-height`, активное поле прокручивается
  в экран.
- **Системные настройки доступности**:
  - `prefers-reduced-motion: reduce` — отключает spring/transform анимации,
    переходы списков, шторок и таймеры.
  - `prefers-reduced-transparency: reduce` — переводит стеклянные панели и
    баннеры на сплошной `--app-surface` и скрывает периферийную ауру
    `ScreenEventPulse`.
  - `prefers-contrast: more` и `forced-colors: active` — добавляют явные
    границы `--app-border-strong` / `CanvasText`.
  - Семантические роли, видимый `:focus-visible` (`2–3px` `--app-focus` /
    `--app-text`), дублирование цвета текстом и формой.

## 8. Архитектура стилей и проверки

Порядок подключения в `frontend/src/main.tsx`:
1. `@heroui/styles` и `sileo/styles.css`;
2. `tokens.css` (переменные тем, шкал и безопасных зон);
3. `styles.css` (legacy-хаб из 7 файлов `styles/legacy/*`);
4. `ui.css` (примитивы, кнопки, `scroll-to-top-wrap`, `.ui-scrim`);
5. `screens.css` (модульный хаб из 36 доменных подмодулей `screens-*.css`);
6. `market.css` (`market-home.css`, `market-catalog.css`, `market-cards-nav.css`, `market-spotify-nav.css`);
7. `ios27-layout.css` (`?ios27=off` отключает этот слой);
8. `ios27-category-menu.css`;
9. `hig-review.css` (`?hig=on` включает альтернативные размеры тач-зон и подписей).

- **Правило анти-монолита**: целевой объём рабочего `.tsx`/`.css` файла — до
  350–400 строк; автопроверка `npm run verify:agent` блокирует файлы от 1000 строк.
- **Автопроверки и визуальный контроль**:
  - Быстрая проверка: `npm run verify:agent`, сборка `npm run build`.
  - UI-регресс: `frontend/tests/design-system.spec.ts`,
    `frontend/tests/all-switches-swipe.spec.ts`,
    `frontend/tests/actions-switch-swipe.spec.ts`.
  - Ручная визуальная приёмка: `npm run snap` и панель Agentation
    (`bottom: 84px`, не перекрывает нижнюю навигацию).
- **Служебная dev-витрина**: экспериментальные концепты карточек (`?showcase=1`,
  `components/cards-showcase/`) изолированы от продакшн-ленты и не определяют
  правила основных карточек `ListingCard.tsx`.

## 9. Технические ориентиры

- [Telegram Mini Apps: WebApp API](https://core.telegram.org/bots/webapps)
- [Apple HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars),
  [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables),
  [Materials](https://developer.apple.com/design/human-interface-guidelines/materials),
  [Typography](https://developer.apple.com/design/human-interface-guidelines/typography),
  [Color](https://developer.apple.com/design/human-interface-guidelines/color)
- [CSS `corner-shape`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/corner-shape)
  и [VisualViewport API](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport)
