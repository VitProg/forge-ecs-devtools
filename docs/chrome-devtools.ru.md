# ForgeECS DevTools — техническое задание

Актуальный scope: полный read-only inspection и diagnostics; внешний adapter-first, без обязательного core/debug. [План](chrome-devtools-implementation-plan.ru.md) содержит 38 задач, [чеклисты](chrome-devtools-work-checklists.ru.md) сохраняют подробные шаги.

Дополнение от 2026-12-29. Статус: проектирование, не реализованный API. Основание — исходный ресёрч выше, текущие `src/descriptors.ts`, `src/world.ts`, `src/query-filters.ts`, `src/events.ts`, `src/state.ts`, `src/features.ts`, `package.json` и вопользовательские UI-референсы. Первые два скриншота Entities визуально дублируют друг друга; сохранены семь различных референсов. Скриншоты описывают рабочие сценарии StaticECS, а не обязательный макет ForgeECS.

### 1. Разбор Unity-референсов и решения для ForgeECS

| Референс | Что видно | Что переносим | Что меняем |
| --- | --- | --- | --- |
| Entities | Фильтр-чип `ExampleTag`, выбор отображаемых типов, Show data, Entity GID, лимит 100, широкая таблица, иконки глаза/замка/корзины | Быстрая выборка по composition, настройка колонок, управляемое раскрытие данных, переход к полному handle | Поиск и query отдельно от колонок; фиксированная колонка идентичности; отдельный инспектор; никаких delete/lock/visibility-команд без явного runtime-контракта |
| Stats | Active/Capacity entities, Entity Types, Events Count/Capacity/Receivers, fragmentation threshold | Сводка мира, каталог типов, счётчики использования и событий | Не переносить StaticECS entity types, capacity и fragmentation как готовые метрики ForgeECS; показывать только измеряемые значения с определённой семантикой |
| Resources | Вертикальный список ресурсов с foldout | Поиск ресурса и дерево значений | Список + инспектор; большие значения загружаются по выбору; runtime-сервисы могут иметь только projector/preview |
| Systems | Группа, имена систем, фазы I/U/D, переключатели, время вызова | Фактический порядок, фазы, поиск дорогих систем, lifecycle | Полные имена фаз ForgeECS, отдельная metadata и profiling; отключение систем не входит в read-only инструмент |
| Settings | Config asset, Collapse All, Reset | Настройки раскрытия, сброс пользовательского layout | Локальные настройки extension вместо Unity asset; сброс настроек не меняет мир |
| State Explorer | Поиск, Refresh, foldout state, Clean/Dirty, hexadecimal mask, основные и computed-поля, коллекции | Отдельный State Explorer, mask с расшифровкой секций, поля и ограниченные коллекции | State не смешивается с обычными ресурсами; computed доступны только через explicit projector; отсутствие полей не равно отсутствию state |
| State Change Log | Поиск, фильтр state, Pause, Refresh/Clear/Copy selected; timestamp, frame, dirty flags, source | Связанный со State журнал, pause отображения, bounded history, детали записи | Источник и frame только при наличии runtime-данных; polling observations отдельно от runtime mark/dispatch; dirty flags не выдаются за список изменённых полей |

Смысл иконок глаза и замка по изображению не установлен; не считать доказанным управление рендерером или заморозкой сущности. Скриншота содержимого вкладки Events нет: её требования ниже спроектированы по ForgeECS EventBus. Systems на изображении содержит одну дорогую строку около 8,94 ms: это обосновывает сортировку по стоимости, но не целевые значения производительности библиотеки.

### 2. Цель, границы и этапы продукта

Пользователь должен найти сущность по составу, увидеть её данные, пройти по relation, проверить resources/state и выяснить, какие системы и события участвуют в сценарии. Основной сценарий приёмки — City: пешеход → компонент ожидания → автобус по relation → очередь/Multi → текущий state → события посадки, если recording был включён.

| Этап | Обязательный результат | Что ещё не обещаем |
| --- | --- | --- |
| P0, foundation | Debug registration, handshake/capabilities, протокол, лимиты, lifecycle, проверяемая модель идентичности | Готовый пользовательский инструмент |
| P1, первая browser-вертикаль | Shell, Worlds/Stats с базовыми counts, Entities + inspector, базовые all/none/any фильтры, Settings, тестовый пример; проверка пользователем | Это промежуточный checkpoint, не конечная цель продукта |
| P2, полный read-only inspector | Queries с логическими/relation AST, Resources, State Explorer, numeric/Multi/relations, projectors и сохранённые представления | Точная история изменений из polling |
| P3, diagnostics | Events recording, State Change Log с точным dispatch source, Systems metadata и opt-in profiling, overhead-report; реализация этих capabilities обязательна для полного релиза | Автоматическое управление game loop, GPU/async attribution |
| P4, full release | Полная browser acceptance, поддерживаемые bundlers/dev-prod/SSR/HMR, packaging/docs/a11y/memory/performance и пользовательская приёмка всех экранов | Публикация выполняется отдельными release actions готовых артефактов |
| За рамками этого ТЗ | Редактирование компонентов/state, создание/удаление entities, переключение систем, renderer picking, pause/step игры, workers, автоматический source mapping | Для каждого требуется отдельный контракт и дизайн |

Все основные разделы видимы в навигации. До реализации capability раздел открывает конкретное состояние «Недоступно в этой версии», а не пустую таблицу. Чтение мира read-only; локальные UI-действия и опциональное управление диагностической записью не считаются командами игровому миру.

### 3. Общая структура и визуальные правила

Одна top-level вкладка **ForgeECS**. Внутри — `Worlds / Stats`, `Entities`, `Queries`, `Events`, `Resources`, `State`, `Systems`, `Settings`. State содержит `Explorer` и `Change Log`. В верхней общей строке: Frame → World → статус соединения → Refresh → Auto refresh → возраст последнего snapshot. Выбранная entity показывается отдельным compact breadcrumb там, где он нужен; текстовый поиск принадлежит активному разделу.

```text
ForgeECS  [Frame: Main ▼] [World: City ▼]  Connected  [Refresh] [Auto: 500 ms ▼]
Worlds/Stats | Entities | Queries | Events | Resources | State | Systems | Settings
Раздел: поиск / фильтры / действия                         Snapshot: 180 ms ago
┌─────────────────────────────────────┬────────────────────────────────────┐
│ Список / результаты                  │ Инспектор выбранного объекта        │
│ sticky header, virtualized rows      │ summary → sections → value tree     │
│                                     │ локальная прокрутка                 │
└─────────────────────────────────────┴────────────────────────────────────┘
Shown: 100   More results available    Capture: off    Snapshot: 14 KB / 1.2 ms
```

Это схема областей, не pixel-perfect макет. При ширине панели от 900 px — список слева, инспектор справа с draggable splitter; рекомендуемые начальные доли 60/40, минимумы 280/320 px. При 600–899 px инспектор располагается снизу; ниже 600 px открывается отдельным detail-view с Back. При высоте 350 px toolbar остаётся доступным, данные прокручиваются внутри. Навигация допускает overflow-menu; не уменьшать текст до нечитаемого размера.

Интерфейс следует light/dark теме DevTools; брендовые mint/yellow используются умеренно для выбранных элементов и акцентов. Не заливать таблицы цветами логотипа. Основной текст 12–13 px, строки 26–30 px, compact режим 22–24 px; числовые значения, mask и handles — monospace/tabular digits. Цвет не является единственным носителем статуса. Нужны контраст WCAG AA, видимый focus и reduced-motion. Это проектные критерии, не утверждение о проведённом accessibility-аудите.

Каждая icon-only кнопка имеет tooltip и accessible name. Tab проходит toolbar → таблицу → inspector; стрелки меняют активную строку, Enter открывает, Escape закрывает popover/drawer, Space переключает checkbox, Home/End перемещают внутри доступного списка. `Ctrl/Cmd+F` при фокусе в панели переводит в локальный поиск; не перехватывать комбинации вне панели и текстовых полей. Tree использует tree/treeitem semantics, tab strip — tablist/tab, виртуализированная таблица корректно сообщает доступные индексы без выдуманного общего row count.

Для длинных имён — ellipsis, полное имя в tooltip и Copy name. Запрещены необъяснённые пустые ячейки: `—` с причиной, `Not captured`, `Unsupported`, `Truncated`, `Absent` и реальный `0` — разные состояния. Refresh сохраняет selection, scroll и раскрытые узлы по стабильным ключам. Строки не пересортировываются на каждый poll, пока пользователь их изучает; пересортировка — явное действие или помеченный режим live-sort.

#### 3.1 Frame, world и соединение

Frame selector в первой версии гарантирует только Main frame. Вариант Known frame URL допустим после явной настройки/предоставления известных URL; `inspectedWindow.eval` поддерживает `frameURL`, но это не API полного перечисления frames. Не выдавать список network resources за достоверное дерево frames. Для одинаковых URL показывать `Ambiguous frame` и блокировать неоднозначное чтение; универсальное адресование frameId/worker требует другого transport и отдельного этапа.

World selector показывает label, debug worldId, alive/disposed, entity count при доступности. Одинаковые label не объединять. Debug ID не равен игровому имени. По умолчанию выбрать единственный мир; при нескольких — предложить выбор. Переключение мира сбрасывает cursor/выбор entity, но сохраняет именованные presets отдельно. Не переносить entity handle между мирами.

Handshake возвращает protocol major/minor, bridge sessionId, library version, capabilities и эффективные caps. Новая регистрация facade получает новый worldId даже при повторном label. Navigation/HMR/replacement bridge меняет sessionId: pending requests и handles предыдущей сессии инвалидируются. Все ссылки состоят из session/frame/world scope и `{epoch,id,generation}`; symbol `EntityGID.world` не сериализуется.

| Состояние | Что видит пользователь | Действия |
| --- | --- | --- |
| Connecting | Индикатор и выбранный target | Retry после завершения попытки |
| No bridge | «Подключите adapter и зарегистрируйте World» | Copy setup snippet / Retry; snippet только после реализации реального API |
| No worlds | «Bridge подключён, миры не зарегистрированы» | Refresh |
| Connected | Версии, world, возраст snapshot | Работа с доступными разделами |
| Slow / stale | Последние данные с timestamp и причиной задержки | Manual refresh; уменьшить частоту |
| UI refresh paused | «Обновление панели приостановлено; приложение продолжает работать» | Resume / Refresh once |
| Incompatible | Полученная и поддерживаемая protocol major | Инструкция обновления; запросы данных остановлены |
| Disconnected / navigating | Старые данные marked stale, действия со ссылками отключены | Повторный handshake |
| World disposed / replaced | Отдельное сообщение; старый выбор tombstone | Выбрать другой мир |

### 4. Worlds / Stats

Worlds — карточки зарегистрированных миров и переход к Stats выбранного мира. Stats имеет краткую сводку сверху и таблицы типов ниже. Не строить полный snapshot мира ради сводки.

| Блок | Поля и поведение |
| --- | --- |
| World summary | Label, debug ID, session, library/protocol versions, lifecycle, alive entity count, snapshot time |
| Descriptor catalog | Name, debug descriptorId, kind, object/numeric storage, registration, usage count если измерен |
| Components / Tags / Multi / Relations | Фильтр по kind/name; Presence count отдельно от Multi record count и relation edge count |
| Events summary | Buffered records и receiver count; per-channel только при capability, не подставлять глобальный total в каждую строку |
| Debug overhead | Последний размер DTO, время его построения, round trip, truncation/drop counters; рядом явно указаны единицы и область измерения |

Клик по типу → Entities с presence-filter; клик по event → Events с channel-filter. Show registered but unused доступен только при полном catalog; неизвестные приложению определения невозможно обнаружить автоматически. Без имён использовать `Unnamed component #<debugId>`; совпадающие имена различать debugId. `stableId` показывать как save identity, не считать runtime-уникальным именем.

В ForgeECS сейчас нет публичной метрики entity capacity/fragmentation, аналогичной StaticECS; таблица не должна её имитировать через `entityCount` или JS array length. Число entity types из Unity не переносится. Memory допускается только как точно описанный объём собственных numeric buffers/диагностических DTO при соответствующем API; не называть его общей памятью мира/heap и не делать вывод об утечках. Дорогие usage counts — Calculate once с scan budget и partial-result marker.

### 5. Entities

#### 5.1 Toolbar, фильтры и колонки

Toolbar: поиск по label/handle → Filter → Columns → Reset view. Поиск по уже загруженным строкам подписывается `Loaded rows`; поиск по миру требует facade support и bounded scan, область поиска видна рядом. Поиск значений компонентов по всему миру не входит в P1.

Filter имеет независимый enable toggle, группы `All`, `None`, `Any`, type picker с поиском и kind badges. Чип показывает оператор/имя, кнопку удаления и полное имя в tooltip. Несколько групп объединены AND; advanced expression редактируется в Queries. Clear filters не меняет колонки. Несуществующий после reload descriptor помечается unresolved, запрос не запускается молча с более широким фильтром.

Columns управляет только отображением: фиксированные ID/label, выбранные presence-колонки и разрешённые scalar field paths. Пресеты `Compact`, `Composition`, `Numeric`; Add column через searchable picker. По умолчанию ID, label, composition summary; не создавать сотни колонок автоматически. Presence для component/tag — Present/Absent; numeric дополнительно scalar fields; Multi — record count; relation — target count. `Show data` включается для конкретной колонки/выбранного объекта, а не запускает deep serialization всей страницы. Исчезнувшее поле отмечается Absent/Unsupported, не числом ноль.

Page size: 25 / 50 / 100 / 200, default 100. Это лимит ответа, а не общее число найденных сущностей. UI показывает `Shown N`, `More available`, `Exact total not calculated`; Count отдельно по запросу, с ограничением работы. Нет ползунка без единиц. По умолчанию стабильный порядок по id; сортировка произвольных payload-полей в P1 не обещается. Сортировка loaded page обозначается именно так; глобальная сортировка требует собственного bounded index/scan contract.

#### 5.2 Таблица и selection

Колонки: `Entity` (sticky, короткий id), optional label, composition preview, пользовательские поля. Полный handle виден по раскрытию/copy, рядом generation и epoch в inspector. Строка выбирается кликом/клавиатурой; single selection открывает inspector. Закрепление объекта означает pin UI selection, а не блокировку сущности в игре. Мультивыбор нужен только для Copy loaded rows в P2, без массовых mutations. Отметить все — только загруженные строки с явным количеством.

Таблица виртуализирована по строкам и при необходимости колонкам. Не вызывать query.toArray() на весь мир для имитации pagination. Facade возвращает opaque cursor и structural version; следующий page request сохраняет filter fingerprint. При structural invalidation — «Состав мира изменился, список обновлён», возврат к первой странице с попыткой сохранить выбранный полный handle; не смешивать страницы разных версий. Страницы и значения не являются атомарным snapshot всего игрового кадра.

Если выбранная entity удалена, показывать tombstone с последним label/handle и временем последнего чтения. Новый объект с тем же id и другой generation не выбирается автоматически. После load/reset epoch старый handle недействителен. Фильтр может перестать включать живую выбранную entity: inspector остаётся с отметкой `Outside current filter`, а не выдаёт её за удалённую.

#### 5.3 Entity inspector

Header: label, complete handle, alive/stale/disposed, Copy handle, Pin selection, Back/Forward по bounded history. Разделы ниже ленивые; collapsed component не требует payload на каждом poll.

| Раздел | Содержимое | Взаимодействия |
| --- | --- | --- |
| Overview | Composition badges и количества по kind | Переход к разделу / фильтр Entities по типу |
| Components | Поиск по имени, expandable value tree, type/source descriptor | Copy bounded value, collapse/expand; никаких редактируемых input в MVP |
| Numeric | Название numeric schema, поля, scalar type и значения | Табличный вид; buffers копируются в DTO внутри допустимого lifetime |
| Tags | Presence badges без пустых деревьев | Open matching entities |
| Multi | Type, total record count если доступен, page rows, preview | Детали одной записи; индекс не считается стабильной identity после мутации |
| Relations | Relation name, single/many, onTargetDelete policy, incoming/outgoing, список handles | Переход к entity; bounded graph отдельным режимом; depth/fanout caps |
| Diagnostics | Снято когда, structural version, ограничение данных/ошибки | Retry section, Copy diagnostic info |

Для relations не додумывать ссылки по числу `id` внутри произвольного объекта. Ссылку делает явный EntityGID projector. Cycles отображаются ссылками на уже посещённые nodes; при превышении лимита видна причина остановки. Incoming edges требуют reverse-index facade support. Удалённая цель показана stale, переход не разрешает её в объект другой generation.

### 6. Queries

Query builder использует тот же result table/inspector, что Entities. Слева/сверху — выражение, справа/снизу — результат. Toolbar: `Run`, `Count`, `Auto run` (off по умолчанию), `Save view`, `Reset`. Изменение draft не запускает сканирование до Run/debounce явно включённого Auto run. Предыдущий результат помечен `Query changed; run again`.

P1: all/none/any. P2: nested and/or/not, related-to/from, reachable-to/from с maxDepth/includeStart и with-target/source с вложенными фильтрами. Target relation — полный handle выбранного мира, ввод через picker/copy-paste валидированного handle; никакого JS expression field. На интерфейсе подписывать смысл направления (`источники, указывающие на target`), а не только неоднозначное `to`.

AST оперирует debug descriptorId, facade преобразует их в реальные descriptor tokens. Пустые операторы следуют core: empty all/none/and истинны, empty any/or ложны; UI предупреждает о явно пустой/универсальной выборке. Удалённый descriptor, target другого мира/эпохи, слишком глубокое выражение, неизвестный оператор — inline validation error с указанием узла. Никаких function predicates/where/eval пользовательского текста.

Saved views хранят label, AST, field paths и layout локально в extension. Переносимый preset ссылается на явные project-defined keys; без них после новой сессии требуется remap. Не привязывать сохранённый query к runtimeId, symbol или minified name. Save view не сохраняет payload мира. Export/import presets допускается позже с той же валидацией AST.

### 7. Resources

Слева searchable список: name, debug descriptorId, runtime category/projector availability, capture status. Справа inspector: metadata → data tree → ограничения. При списке не сериализовать значения всех ресурсов. Refresh выбранного ресурса не перезапускает другие инспекторы.

Resource может быть числом, объектом, сервисом с функциями, state alias или host object. State resource alias показывает `State alias` и ссылку на State Explorer; не создавать два независимых state-инспектора. Функции/DOM/renderer objects имеют preview без вызова методов. Наличие codec для save не означает, что его можно автоматически вызвать для debug: нужен отдельный opt-in projector без побочных эффектов.

Projector может возвращать именованные sections, display labels и явные entity links; результат всё равно проходит общие limits/schema. Getter не выполняется автоматически ради красивого computed value. Ошибка projector локализована в выбранной section, приложение продолжает работать. Ресурс удалён/заменён — stale или re-inspect по текущей registration revision; старый snapshot подписан временем, не выдаётся за актуальное значение.

### 8. State: Explorer

State — самостоятельный раздел, а не только вкладка Resources. Его две внутренние вкладки: `Explorer` и `Change Log`. Выбранный state сохраняется при переходе между ними; кнопка `Show changes` открывает журнал с state-filter. Структура на Unity-референсе полезна как quick overview, но большая коллекция foldouts не должна заставлять прокручивать все состояния, чтобы найти одно.

Explorer: searchable список states слева, inspector справа; optional `Cards`-режим для нескольких закреплённых states позже. Toolbar: Search, `All / Dirty now / Pinned`, Refresh. Dirty now отражает текущий snapshot и может не поймать изменения между polls. Список: label, debug stateId, stableId по tooltip, Clean/Dirty, debugVersion; поиск по label/stableId, не по всем вложенным данным.

| Inspector section | Обязательные поля и правила |
| --- | --- |
| Identity | Label, debug stateId, stableId, связь с resource alias, snapshot timestamp |
| Status | `hasChanges`, `debugVersion`, `debugDirtyMask`; dirty mask в unsigned hex `0x00000000` и раскрываемой расшифровке |
| Sections | Name, bit mask, active/inactive; неизвестные биты показаны как Unknown bits, не пропускаются |
| Data | Read-only bounded дерево результата `read()`; свойства сгруппированы projector-ом либо показаны как обычные поля |
| Computed / Projected | Только явно зарегистрированные debug sections/projectors; подпись `Projected`, способ получения и ошибки |
| Collections | Размер если известен, показанный диапазон, truncated marker; optional табличный вид; limit не скрывается |
| Observation | Версия при предыдущем опросе, наличие наблюдаемого отличия, age и provenance; без заявления о полной истории |

StateDef отличается от DescriptorKind: у state есть свой key, stableId, options.sections, changedEvent/resource. Facade отдельно регистрирует его metadata и связь со StateHandle; нельзя подставить state в catalog обычных компонентов или выводить данные из `actions`/runtime context. Для default sections отображать `all = 0x00000001`. Флаги определяются options.sections, а не именами data fields.

`Clean` значит «на момент чтения debugDirtyMask == 0». После dispatch mask может быть сброшена, хотя значения недавно изменились. `debugVersion` в текущем core увеличивается при dirty marking; это не номер кадра, не версия каждого поля и не количество точных фактических изменений. Состояние `Clean; version changed since previous poll` корректно. `mutable()` без markChanged может изменить данные без роста version. UI не делает обратный вывод «версия прежняя — данные точно прежние».

Optional toggle `Highlight observed differences` сравнивает только два собственных ограниченных DTO одного state в одной сессии, в пределах одинаково captured paths. Подсветка означает `Different from previous captured value`, исчезает по настройке/следующему чтению, не меняет dirty mask. Если ветка не была снята, truncated или projector нестабилен — `Not comparable`, а не unchanged. Большие коллекции не deep-compare целиком. Сброс dirty, вызов actions и изменение state отсутствуют в MVP.

При отсутствии данных различать: `State has no enumerable data`, `Projector not registered`, `Unsupported value`, `Read failed`, `Data truncated`. Сообщение Unity «Нет публичных свойств» не переносить буквально на TypeScript-модель. Computed get-only на скриншоте не даёт разрешения вызывать любой JS getter. Кнопки Expand all/Collapse all действуют на загруженное дерево в рамках max depth/nodes; не обходят весь runtime.

### 9. State: Change Log

Это журнал диагностических записей, а не автоматическое следствие refresh Explorer. Источник каждой записи явно указан: `Observed`, `Dirty mark`, `Dispatch`, optional `Restore`. P2 может показывать только Observed entries, выключенные по умолчанию. Runtime mark/dispatch/restore требуют opt-in hooks P3, отдельной capability и bounded ring. Их типы не смешивать без badges.

#### 9.1 Layout и действия

Toolbar: Search → States multiselect → Sections filter → Source kinds → `Recording` → `Pause view` → Refresh → Clear view → Copy selected. Список записей слева, details справа, resizable splitter. Header сообщает `Recording since …`, `Captured N`, `Overwritten N`, `Lost during polling N`, `Filtered N (loaded)` и retention limits; неизвестное число показано `—`, не нулём.

Строка: sequence, capture time, state label, kind, section summary; frame — optional. Новые записи добавляются в согласованном порядке capture sequence; при ручном scroll автопрокрутка останавливается и появляется `N new; Jump to latest`. Выделение удерживается по session/stream/sequence, а не индексу строки.

`Pause view` фиксирует отображение/автопрокрутку журнала, runtime recording продолжает идти и ring может вытеснять старое. `Stop recording` отключает capture hook, не ставит на паузу игру. `Clear view` ставит локальный watermark/очищает локальный список, не сбрасывает state и не вызывает state.clearDirty. Полное очищение shared runtime ring не включать в MVP: это влияет на других клиентов. Refresh при Pause view может один раз обновить зафиксированный список по явному действию, состояние Pause сохраняется.

#### 9.2 Детали записи и семантика времени

Details: record sequence/kind, state identity, source clock/time, frame/phase если переданы приложением, observed version или version before/after когда hook это реально знает, unsigned dirty mask, decoded section names, payload preview и ограничения, source label при наличии. Copy selected копирует bounded DTO с provenance и truncation metadata, без скрытых runtime references.

| Kind | Что означает запись | Что запрещено обещать |
| --- | --- | --- |
| Observed | Panel сравнила две успешно полученные выборки; время — observation time | Точный момент изменения, все промежуточные значения, игровой frame или callsite |
| Dirty mark | Hook наблюдал вызов marking с переданной mask | Изменение каждого поля секции или фактический diff |
| Dispatch | Hook наблюдал отправку state change batch и captured mask | Каждую запись mutable/каждую операцию с данными |
| Restore | Explicit hook зафиксировал restore и metadata | Автоматическое восстановление старых values или прежней identity |

Встроенный `changedEvent` — возможный источник dispatch-данных через диагностический hook в send, без дополнительного удерживающего receiver. Для detailed changes core может отправлять специализированные события вместо общего changedEvent; universal State Change Log требует state-level hook с явно заданной точкой dispatch. Нельзя считать наличие подписки на changedEvent полной историей всех состояний.

Гарантируется порядок только внутри конкретного stream/session. Timestamp runtime берётся из монотонного clock; wall-clock — optional представление, не точное основание для сортировки нескольких frames. `frame` берётся только из integration hook, иначе `Not provided`. Source — explicit label; stack trace опционален и по умолчанию выключен из-за overhead. Если источник неизвестен, показывать `Not provided`, без ссылки на случайную систему. Mapping dirty sections → fields — только explicit metadata, не эвристика по похожим именам.

Before/after values не обязательны: по умолчанию лог хранит metadata, mask/version и ограниченные preview. Нельзя сохранять live state object, замыкания и borrowed buffers в ring. Values capture — отдельная opt-in настройка с caps; `oldValue not captured` отличается от реального undefined. Ring хранит уже detached bounded записи, чтобы поздний просмотр не показывал текущее значение вместо исторического.

При отсутствии capture: «История не записывалась; включите запись для будущих изменений». При reconnect показывать границу session/gap. Для шумных частый input-state-событий из референса нужны фильтр state/section и optional aggregation: `N records in interval`, явно обозначенная группировка, возможность раскрыть только реально сохранённые entries. Sampling/aggregation не превращать в утверждение, что исходных изменений было меньше.

### 10. Events

Два режима: `Channels` и `History`. Channels показывает known event descriptors, buffered records/receivers при наличии per-channel stats, доступность capture. История — отдельный диагностический ring; bufferedEventCount не есть длина истории. Event definitions, известные лишь по каталогу приложения и ещё не использованные в EventBus, отмечаются `Declared; no runtime stats`, а не ложным нулевым channel count.

History toolbar: channel multiselect, Search loaded payload previews, Start/Stop recording, Pause view, Refresh, Clear view, Copy selected. Таблица: sequence, source time, channel name, bounded payload preview, explicit entity references при projector support. Details: descriptor identity, timestamp, captured payload tree, truncation/errors, связанные entity links. Event не обязан принадлежать entity; нельзя извлекать связь из любого поля `id`.

Capture — hook в send с ограничением времени/размера, без receiver, который удерживает core queue. Не вызывать save-codec и не потреблять события вместо приложения. При payload capture error можно сохранить metadata с error marker; gameplay send/receiver semantics не меняются. Переключение capture не восстанавливает прошлые events. Исторический handle открывается только если ещё alive; иначе tombstone.

History использует monotonically increasing sequence и read-after cursor. Различать: overwritten в runtime ring; gap относительно последнего cursor клиента; skipped/sampled по политике записи; filtered локально в загруженном окне. При выключенной записи счётчики не означают «событий в игре не было». Переключение вкладок UI не отправляет новые игровые events.

### 11. Systems

Список слева/сверху, selected system details справа/снизу. Toolbar: имя/label, phase, feature/group если приложение их зарегистрировало, `Metadata / Profiling`, sort `Execution order / Last / Mean / Max`, toggle instrumentation capability. По умолчанию порядок выполнения.

Колонки: label, phase, numeric order, registration sequence, lifecycle status; last/mean/max, calls, sample window и observed errors только при hooks. Фазы core: `once`, `update`, `fixed`, `late`, `render`; `init`/`destroy` — lifecycle операции, event handler — отдельный invocation kind поверх update receiver wrapper. При одинаковом order учитывается registration sequence. Одну и ту же функцию, зарегистрированную дважды, показывать двумя registrationId.

Rate-limited system показывает заданную frequency при metadata support и две разные вещи: wrapper checks и actual inner invocations. Не выдавать skipped wrapper call за вызов игровой системы. Feature/group label не выводится автоматически из namespace/minified function name; при отсутствии — `Ungrouped`. Factory contexts никогда не сериализуются автоматически.

Details: registration metadata, lifecycle, current phase/order, event descriptor для receiver, frequency, explicit source link если интеграция его предоставила, bounded recent samples. Нет checkbox enable/disable в read-only инструмент. Отсутствие timing hook — `Not instrumented`; `0.00 ms` допустимо только для реально измеренного малого значения с отображением precision по tooltip.

Timing измеряет synchronous elapsed time непосредственно вокруг конкретного actual invocation через monotonic clock. Sample count/window/start/end обязательны. Для исключения фиксировать error sample в finally и сохранять исходную семантику throw. Async continuation, GPU, полный frame и browser rendering в эти ms не входят. Inclusive wrapper и inner timing не суммировать дважды. Не показывать % frame без explicit frame boundary/duration; при доступной только сумме sampled callbacks подписывать `% measured callbacks`. Profiling off по умолчанию; отдельно измерить overhead его включения.

### 12. Settings и сохранение представлений

| Группа | Настройки | Scope / default |
| --- | --- | --- |
| Appearance | System/light/dark, density, font size, reduced motion | Локально, system/normal |
| Refresh | Manual / 250 / 500 / 1000 / 2000 ms; slow backoff | Локально; 500 ms только у видимой подключённой панели |
| Entities | Page size, columns, splitter, collapsed/expanded mode | По view и project-defined world key; page 100 |
| Value display | Numeric precision, raw value copy, mask hex/decoded | Локально; форматирование не меняет сохранённые числа |
| State | Highlight observed changes, retention of local observations | Off по умолчанию; ограниченный локальный buffer |
| Recording | Events/state/timing scopes, limits, duration lease | Runtime opt-in; не восстанавливать автоматически по старому local flag |
| Data limits | Effective page/depth/bytes/capture caps, источник ограничения | UI не может увеличить host hard caps |
| Reset | Reset layout / Reset local settings с указанием scope | Не вызывает reset/load/clearDirty мира |

Collapsed policy: `Collapsed`, `Remember per type`, `Expand loaded simple fields`; не `Expand everything in world`. Настройки хранятся в extension-local storage с версией schema, без telemetry. Если выбран chrome.storage.local, manifest отдельно объявляет `storage`; базовый transport по-прежнему не требует host/debugger permissions. Вариант storage для финальной реализации фиксируется на P0. Payload, event history и state snapshots по умолчанию не сохраняются между сессиями. Origin/project scope нужен только для layout/presets, но не делает runtime IDs переносимыми.

### 13. Контракт UI ↔ debug facade

Этот раздел — дизайн DTO внешнего adapter, не существующий API core. Используем публичный основной entry ForgeECS и explicit definitions/providers. Обязательного `/debug` subpath нет. Нужные generic observer/paging APIs добавляются только по evidence задач T26–T30; core не зависит от wire protocol/Chrome.

#### 13.1 Идентичность и envelope

| DTO / поле | Контракт |
| --- | --- |
| Scope | sessionId, выбранный frame target, debug worldId; только extension знает inspected tabId, page payload не может перенаправить запрос в другой tab |
| EntityHandle | worldId + epoch/id/generation внутри session scope; все числа проверены на допустимый integer range |
| DescriptorInfo | debug descriptorId, label, kind, optional numeric schema/stableId/project key; symbols не сериализуются |
| StateInfo | Отдельный stateId, stableId, label, sections masks, resource/event alias refs; не DescriptorKind |
| Request | protocol major/minor, requestId, sessionId, expected worldId/epoch где нужен, allowlisted op, валидированные JSON args |
| Success | requestId, sessionId, snapshotId, capturedAt monotonic clock domain, data, effective limits, truncation/warnings, build duration |
| Failure | requestId, typed code, bounded user-safe message, retryability; без непроверенного HTML/stack execution |
| Page | rows, opaque nextCursor/null, structuralVersion/filter fingerprint, hasMore, optional exactTotal и его provenance |
| ValueNode | Discriminated JSON DTO: scalar/object/array/typed-array/entity-link/unsupported/reference/truncated/error; stable path в captured tree |
| StreamPage | streamId, afterSequence, records, nextSequence, oldestAvailable/newest, gap/overwritten counters, capture status/lease |

Числа NaN/Infinity и undefined представлены tagged values, bigint — ограниченной строкой с type marker. Cycles — локальные reference node IDs, а не циклический JSON. Data property с именем `__proto__` отображается как данные; не merge-ить произвольные поля в config/prototype. UI рендерит текст через safe text rendering, не innerHTML. Domain labels/source URLs не являются командами; source navigation допускает только валидированную поддерживаемую схему/target.

#### 13.2 Операции и минимальные ответы

| Операция | Args → результат | Этап |
| --- | --- | --- |
| handshake | Protocol request → versions, session, capabilities, effective caps | P0 |
| listWorlds | cursor/limit → world summaries page | P0 |
| describeWorld | worldId → lifecycle, entity count, catalog metadata/version | P1 |
| listDescriptors | worldId, kind/name, cursor → bounded catalog page | P1 |
| listEntities | worldId, filter AST, columns, cursor/limit → entity summaries page | P1 |
| inspectEntity | full handle, selected sections/paths → detached bounded details | P1/P2 |
| query / countQuery | worldId, AST, work budget → page / exact-or-partial count | P1 basic / P2 advanced |
| listResources / inspectResource | cursor / resourceId + revision + paths → summary page / value nodes | P2 |
| listState / inspectState | cursor / stateId + paths → state summaries / status+sections+value nodes | P2 |
| describeStats | worldId, selected metrics, optional bounded scan → values with availability/provenance | P1 basic / P2 richer |
| listSystems / inspectSystem | worldId, cursor / registrationId → metadata and available samples | P3 |
| describeCapture | worldId → events/state/timing recording capabilities, lease/status/counters | P3 |
| setCapture | owner/session, requested streams/options/lease → effective options; diagnostic control only | P3 |
| readEvents / readStateChanges | stream, afterSequence, filter, limit → StreamPage with explicit gaps | P3 |

Capabilities отдельны: entityCatalog, numeric, multi, incomingRelations, graphTraversal, resources, stateRead, stateSections, eventChannelStats, eventHistory, stateMarkHistory, stateDispatchHistory, systemMetadata, systemTiming, projectors. Наличие одного не включает остальные. Missing capability не вызывает infinite retry. Required P1 operations недоступны → диагностическое сообщение о несовместимом facade.

Ошибки: NO_BRIDGE, PROTOCOL_MISMATCH, WORLD_GONE, SESSION_CHANGED, STALE_ENTITY, CURSOR_INVALIDATED, UNKNOWN_DESCRIPTOR, UNSUPPORTED_CAPABILITY, INVALID_FILTER, LIMIT_REACHED, SNAPSHOT_FAILED, CAPTURE_EXPIRED, TARGET_AMBIGUOUS. UI различает retry, reselect, edit query и unsupported. Ошибка одной value node не превращает весь мир в Disconnected. При TIMEOUT со стороны UI отмечать только истечение ожидания, не утверждать, что page JS остановлен.

#### 13.3 Лимиты и стоимость

Стартовые значения для P0/P1, подлежат проверке bench/smoke; это caps, а не доказанная производительность. Host может задавать меньшие значения. UI показывает effective limits и причины усечения.

| Ресурс | Default / hard cap первой версии |
| --- | --- |
| Entity/catalog page | 100 / 200 rows; world summaries 20 / 100 |
| Payload одного ответа | 128 KiB UTF-8 JSON, включая envelope; резервировать место для markers |
| Value tree | depth 5, max 500 nodes/response, 50 properties/object, 50 collection items/section |
| Строки | preview 512 chars; одно раскрытое значение до 4096 chars в том же byte cap |
| AST | depth 8, 64 nodes, до 32 descriptor IDs в presence node |
| Scan | до 2000 visited candidates и cooperative budget 4 ms/request; достигнут лимит → partial/cursor, не полный синхронный scan |
| Relation graph | depth default 1, max 4; до 100 nodes и 200 edges в пределах общего byte cap |
| Events/state runtime ring | отдельно: до 1000 records и до 1 MiB detached DTO; preview до 2 KiB/record |
| Timing samples | до 120 samples/registration и 10000 samples/world; общий profiling budget/лимит регистраций |
| Локальные history lists | до 2000 records и 2 MiB на stream; навигация entity history до 50 handles |
| Capture lease | 30 s, renew при видимой панели каждые 10 s; после expiry capture прекращается |
| Poll | default 500 ms, min 250 ms; backoff до 2–5 s при slow/error; один in-flight eval на target |

Для collection без дешёвого length/size показывать unknown total; не проходить весь iterable ради count. Cursor для scan хранит traversal position и scope/version, не обещает snapshot isolation. Filtered stream reads тоже имеют scan cap; cursor может продвинуться без matched rows. Сам filter не обязан выполнять полный обход до нахождения 100 matches.

Лимит времени cooperative: обычный синхронный getter, proxy trap или пользовательский projector нельзя принудительно остановить таймером. Не вызывать getters/toJSON/custom iterators автоматически; projectors — доверенная opt-in ответственность приложения, с измерением и auto-disable после ошибок/превышения бюджета по завершении вызова. Перед каждой порцией работы проверять node/byte/scan budget; усекать во время построения, а не после огромного JSON.stringify. Нельзя обещать hard real-time гарантию на произвольном JS.

### 14. Polling, consistency и lifecycle

Один scheduler обслуживает видимую панель. Приоритеты: selection details → current page → лёгкая сводка; не обновлять все вкладки каждые 500 ms. В одном poll допускается bounded batch только для согласованных частей открытого экрана, с единым response byte cap. Hidden panel останавливает data polling; capture lease не продлевается. Переход на другую вкладку не приводит к постоянному скрытому снятию state/resources.

`Refresh` во время запроса объединяется в один pending refresh. Ответ применим только при совпадении request scope, session, world, selection revision и query fingerprint; запоздавшие результаты от старого выбора отбрасываются. Сменив selection, UI не запускает параллельный eval для обхода ожидания. UI timeout не отменяет синхронный JS inspected page: не открывать новые overlapping запросы после timeout; дождаться callback, navigation или явного reconnect с инвалидацией старого scope.

Timestamp каждой секции виден; данные разных polls могут не совпадать по моменту. Atomic game-frame snapshot возможен только через отдельный explicit app barrier; протокол без explicit app barrier этого не обещает. `Pause UI refresh` фиксирует DTO, но приложение продолжает жить. Export/Copy — только уже захваченный bounded DTO, не полный save world.

Recording ownership ограничен extension client/session и lease. Закрытие DevTools/reload приводит к cleanup или lease expiry; bounded rings не растут бесконечно. Если несколько клиентов поддерживаются позже, нужна owner-aware subscription aggregation: один клиент не выключает чужую запись. В первой версии duplicate client должен получить BUSY/explicit shared-read-only режим, а не молча перехватить управление capture.

При unregister/dispose мира facade снимает hooks, освобождает rings/metadata references и не удерживает World через глобальную Map. Для закрытых/missing bridge targets используется редкий retry, а не tight loop. Capture по умолчанию off и не включается скрыто при старте игры.

### 15. Предлагаемые границы реализации

Это план новых модулей, не существующие пути: transport/protocol, optional runtime debug facade, panel shell/state, common virtualized table/value tree, feature views Entities/Queries/Resources/State/Events/Systems, storage/presets, test fixtures. Panel не читает приватные Map/arrays core через приведённые типы или arbitrary reflection. Introspection строится на registered metadata/public APIs/providers; при необходимости минимального generic core API его стоимость и семантика проверяются отдельно, mutable storage наружу не выдаётся.

На foundation этапе metadata/catalog/providers регистрируются во внешнем adapter. Public API используется для чтения известных definitions; позднее подключение работает только для переданных приложением типов. Exact automatic dispatch/send и строгий paging закрываются узкими providers/seams только при подтверждённом gap (T26–T30). История до включения capture недоступна.

Renderer integration вынесена в application adapters: labels, projected fields, links, frame marker, feature/group labels. Контракты UI остаются независимыми от Unity, Three.js, DOM, Pixi и City. Workers и isolated contexts в первой версии показываются unsupported; не заставлять main-frame bridge изображать недоступные миры.

### 16. Приёмка и проверки

| ID | Сценарий | Критерий |
| --- | --- | --- |
| A01 | Чистый core import / debug entry без registration | Нет глобального bridge, активного polling/capture и автоматической регистрации миров; packaging/export smoke |
| A02 | Страница без bridge / bridge без миров | Разные полезные empty states, Retry без infinite loop |
| A03 | Два мира с одинаковым label | Видны разные IDs, selection/requests не пересекаются |
| A04 | Удаление/reuse id, reset/load, HMR | Старый handle остаётся tombstone; другая generation/epoch/session никогда не подменяет выбранную entity |
| A05 | All/None/Any и колонки | Смена колонок не меняет membership; Clear filters не меняет layout; пустые AST соответствуют core |
| A06 | 100000 entities, page size 100 | Bounded scan/DTO, виртуализация; точный total не вычисляется скрыто; partial результат явно обозначен |
| A07 | Изменение composition между pages | CURSOR_INVALIDATED; страницы разных structuralVersion не смешиваются |
| A08 | Entity пропала из фильтра, но alive | Inspector остаётся с Outside current filter |
| A09 | Numeric + Multi + cyclic relations | Correct read-only values, buffers не detached, страницы/граф соблюдают caps, stale targets не разрешаются заново по id |
| A10 | Resource с циклом, getters, toJSON, большим TypedArray, throwing projector | Getters/toJSON не вызываются автоматически; markers/limits; ошибка локальна; исходный buffer остаётся attached |
| A11 | State Clean после dispatch с изменившейся версией | Clean и version change показаны одновременно; никакого ложного exact diff |
| A12 | State mutable без markChanged | Observed value difference возможен при прежней version; UI не выдаёт это за runtime mark |
| A13 | State sections и sign bit | Mask корректно отображается unsigned hex; decoded/unknown bits; default all section |
| A14 | State log с отсутствующими frame/source/oldValue | Not provided / Not captured; никаких вымышленных кадров, source и old values |
| A15 | Быстрые изменения между polls | Observed помечен как неполная выборка; runtime stream отдельно; gaps/overwritten видимы |
| A16 | Events без receivers, drain, включение capture позднее | Игровая очередь не удерживается debug receiver, прежние события не реконструируются |
| A17 | Pause view / Stop recording / Clear view | Три разных действия; gameplay/state dirty не меняются |
| A18 | Systems rate-limited wrapper / exception | Метаданные и actual-call samples различаются; ошибка gameplay распространяется как до profiling |
| A19 | Hidden/closed panel, lease expiry | Data polls прекращаются; capture ограничен lease; rings bounded, hooks сняты при dispose |
| A20 | Slow eval, selection change, navigation | Нет overlap; поздний ответ не обновляет новый scope; timeout не объявляет выполнение отменённым |
| A21 | Unknown protocol/operation/capability, oversized/malformed DTO | Typed state/error; payload не выполняется как код и не ломает shell |
| A22 | Main frame, known iframe URL, два одинаковых iframe URL, worker | Поддерживаемые targets работают; ambiguous/unsupported показаны честно |
| A23 | Light/dark, 400/700/1200 px, keyboard, long names | Доступны toolbar/details, корректный focus и full name, нет необходимости горизонтально прокручивать весь экран |
| A24 | Same-name/unnamed descriptors, reload saved view | IDs различаются; unresolved preset не расширяет запрос молча |
| A25 | Симуляция City | Поиск пешехода → inspect wait → bus relation → Multi queue → State → recorded event при включённом capture |

Отдельный overhead-report: core без debug import; debug entry без world registration; registration с открытой/скрытой панелью; Entities poll; State Explorer; Events/State capture; profiling. Для одного и того же seed/workload фиксировать browser/library versions, hardware, sample duration, mean/p95 frame time при app frame instrumentation, snapshot build/round-trip time, payload bytes, allocations/retained diagnostic memory и dropped records. Без app frame hooks не заменять frame metrics длительностью poll. Проверить освобождение диагностических объектов после unregister/close/lease expiry средствами browser memory tooling. Целевой предварительный budget build snapshot — p95 до 4 ms на согласованном workload, с обязательным отчётом и уменьшением объёма/частоты при превышении; это критерий для измерения, не текущая гарантия.

Minimum Chrome version фиксируется после unpacked-extension smoke на поддерживаемой версии, с перечнем реально использованных APIs. Edge и другие browsers не заявляются до проверки. Документация должна содержать integration example, перечень capabilities/limits, значение Pause/Recording/Clean и troubleshooting отсутствующего bridge.

### 17. Порядок выполнения и Definition of Done

Полная очередь — [38 задач реализации](chrome-devtools-implementation-plan.ru.md); подробные acceptance шаги — во [вложенных чеклистах](chrome-devtools-work-checklists.ru.md).

1. T01–T08: публичный API/protocol/adapter/transport и первая Entities вертикаль.
2. T09: рабочий artifact и первая пользовательская проверка в Chrome. Это checkpoint продолжения.
3. T10–T25: все данные/инспекторы/Queries, storage, streams и app-side instrumentation с соблюдением точных dependencies.
4. T26–T30: доказанные gaps закрываются минимальными typed APIs/providers; polling не заменяет exact history.
5. T31–T36: полные logs/profiling/frames/settings и build compatibility.
6. T37–T38: полный acceptance report, release candidate, пользовательская проверка и отдельные публикации проверенных артефактов.

Экран готов, когда есть runtime-backed fixture, source/capability/cost, empty/error/stale состояния, caps и browser evidence. Capability off по отсутствию app registration допустима; отсутствие реализации вместо заявленной функции — нет.

### 18. Источники и хранение материалов

Chrome APIs повторно проверены при дополнении ТЗ: [inspectedWindow](https://developer.chrome.com/docs/extensions/reference/api/devtools/inspectedWindow) — page context, JSON return, frameURL; [panels](https://developer.chrome.com/docs/extensions/reference/api/devtools/panels) — panel lifecycle и UI hooks; [Extend DevTools](https://developer.chrome.com/docs/extensions/how-to/devtools/extend-devtools) — devtools page и доступность API. Эти источники подтверждают transport restrictions, а не существование предложенного ForgeECS debug API. Для chrome.storage.local см. [storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage) при фиксации storage backend.

UI-сценарии референсов описаны в этом документе. Исходные скриншоты и внутренние игровые данные в публичный репозиторий не включаются.


### 19. Проверка по C# StaticECS и архитектура adapter-first

Пользователь уточнил архитектуру: отдельный `forge-ecs-devtools` содержит Chrome extension **и** небольшой npm integration adapter. Приложение регистрирует там необходимые debug definitions, readers/projectors и providers. Dev/prod правила и integration docs находятся в этом же репозитории. Обязательные изменения основного ForgeECS и `/debug` entry отменены; сначала проверяем возможности публичного API.

Для проверки изучены локальные package-cache snapshots `com.felid-force-studios.static-ecs@5f89bb6485c9`, `com.felid-force-studios.static-ecs-unity@4aeadea2293f` и app-level код приложения-референса в Unity-проекте. Исходники C#/TypeScript не менялись, Unity/compile/build не запускались.

#### 20.1 Что в C# сделано отдельным пакетом

В `Packages/manifest.json` ECS и Unity-интеграция — разные Git dependencies. код приложения-референса явно вызывает `EcsDebug<WT>.AddWorld<SystemsType>()` после создания/регистрации и до initialize систем. код приложения-референса — тонкое app window поверх generic StaticEcsView из интеграционного пакета.

`Runtime/Debug/EcsDebug.cs` в StaticEcs-Unity:

- держит registry подключённых worlds в editor-only data;
- при explicit AddWorld создаёт WorldData, event history buffer и DebugViewSystem;
- устанавливает core event listener и добавляет debug system;
- RemoveWorld снимает listener/registry entry;
- тела AddWorld/RemoveWorld gated через `UNITY_EDITOR` и `((DEBUG || FFS_ECS_ENABLE_DEBUG) && !FFS_ECS_DISABLE_DEBUG)`; сигнатуры методов могут остаться без работы за пределами guard.

`Editor/FFS.StaticEcs.Unity.Editor.asmdef` имеет includePlatforms Editor. `Editor/View/StaticEcsView.cs` создаёт вкладки Entities/Stats/Events/Resources/Systems/Settings и перерисовывает UI по собственному interval. Runtime DebugViewSystem имеет отдельный refresh interval 100 ms и лимит результата; он строит snapshot, затем UI читает его. Это подтверждает полезность трёх отдельных уровней: подключение adapter → snapshot/capture → отображение.

`DebugViewSystem` также содержит command queue для изменений entity/components. В наше read-only инструмент она не переносится. UI click не должен изменять ECS только потому, что Unity-инструмент это умеет.

#### 20.2 Что при этом уже существует в самом StaticECS core

Внешняя Unity-интеграция не обеспечивает discovery/history магически:

| Возможность | Локальный C# источник | Значение для ForgeECS |
| --- | --- | --- |
| Type-erased dynamic access | core `Src/World.Handle.cs:38` и далее: WorldHandle, component/event/resource/system handles | В C# уже есть широкий runtime introspection API; прямого аналога всего этого в TS не предполагать |
| Список типов/ресурсов/систем | core `World.Data.cs`, `World.Handle.cs`, `Systems.cs:693`–`699` | В TS начинаем с переданных приложением definitions, не читаем private Maps |
| Event history с sent/read/suppressed | core `World.Events.cs:257`, вызовы listener около `506/529/732`; внешний `StaticEcsWorldDebug.cs` собирает history | Без core hook внешний TS adapter не видит все внутренние emissions и receiver consumption; app-level recording имеет явно ограниченный scope |
| System timing | core `Systems.cs`: Stopwatch/AvgUpdateTime под FFS_ECS_DEBUG | В TS возможен explicit app registration wrapper; нельзя получить точное system time одним polling |
| Compile exclusion | `#define FFS_ECS_DEBUG` от DEBUG/ENABLE с приоритетом DISABLE; listener calls внутри guard | Наш аналог — dev-only import + production output validation, а не runtime флаг с оставшейся instrumentation |

В `DebugViewSystem.RefreshSnapshot` C# ограничивает выдачу через break, но query implementation отличается от TS. Это не доказательство bounded стоимости `ForgeECS.query(...).iterate()`: текущий TS queryCache строится целиком до yield. Нужно измерять наш source, а не переносить обещание скорости по похожему API.

Полезная ловушка с единицами: AddWorld принимает `eventHistoryCount = 8192`, но передаёт его в первый параметр `PageRingBuffer(pageCount, pageSize = 16)`. Это 8192×16 allocated slots, а не 8192 records. В TS caps должны явно различать records/pages/bytes; не переносить имя параметра как доказанную семантику capacity.

#### 20.3 State debug — отдельный слой самого Unity-приложения

Это важно для происхождения двух последних скриншотов: их реализация находится в код приложения-референса, а не во вкладке стандартного StaticEcs-Unity inspector.

| Слой | Источник | Наблюдаемое поведение |
| --- | --- | --- |
| State registry | код приложения-референса | Читает публичный CoreState.Nodes, добавляет metadata и сортирует; это не автоматическое обнаружение без state registry |
| Metadata cache | код приложения-референса | Кэш по Type, display-name attributes, public properties; чтение PropertyInfo исполняет getter |
| Explorer | код приложения-референса | Editor-only окно, metadata/value display, dirty mask/version; getters/computed показаны через reflection |
| History ring | код приложения-референса | 512 entries, overwrite, metadata/dirty sections/preview значений; не old/new каждого MarkDirty |
| Capture boundary | код приложения-референса | AppendFromNodes до SendChanges/ClearDirty под STATE_DEBUG_LOGGING/UNITY_EDITOR/DEVELOPMENT_BUILD |
| Log UI | код приложения-референса | Editor-only list/details с фильтрами и копированием записи |

`Frame` в этом журнале — счётчик вызовов DispatchPendingChanges, не автоматически Unity Time.frameCount. Timestamp накапливается из GameDeltaTime, дополнительно есть Unix ms; source label заполняется пустой строкой. Значит UI нельзя обещать настоящий frame/callsite, если интеграция их не передала. Лог фиксирует pending dirty batch до dispatch, а не каждое присваивание.

Editor windows gated, но часть debug-классов/metadata cache/state debug version в этом проекте сама по себе не имеет аналогичного outer guard. Скомпилированный C# release и объём stripping здесь не проверялись. Поэтому в TS отдельно доказываем отсутствие runtime code в production, а не делаем вывод из скрытого окна.

#### 20.4 Адаптация без обязательного изменения ForgeECS

Проектируемый explicit attach принимает world и набор debug definitions: entityTypes, states, resources, labels/projectors, optional entity source. Все descriptor refs берутся из кода приложения; metadata остаётся во внешнем adapter. Такое подключение может работать после создания мира, если приложение передало существующие definitions. Metadata registration не вызывает factories и не повторяет gameplay registration.

- Entity inspector читает known types через has/read; unknown definitions не считаются absent. UI подписан `Registered debug types / Known composition`.
- State Explorer получает известный StateDef, читает текущий handle через public state.get/tryGet и read/debugVersion/debugDirtyMask. Computed values доступны только через explicit projector; generic getter reflection из C# не переносится.
- Resources читаются через известный descriptor/public resource API; opaque сервис показывается projector-ом.
- Events/system metadata могут регистрироваться явно; exact internal event history/timing отсутствуют, пока соответствующий app boundary/wrapper/hook не подключён.
- История state через polling — Observed. Более точный app dispatch log требует явной точки capture до dispatch/clear; если core делает автоматический dispatch внутри недоступного callback, внешний polling не заменяет hook.

Режимы Entities: public-query source без core правок подходит для manual первого прототипа, но имеет non-bounded scan/cache cost; dedicated paged provider или tracked subset может дать строгие scan caps. Registry revisions не называются core structuralVersion. Cached pages в query-source — captured список с timestamp и повторной проверкой lifetime каждого handle, не обещание live atomic world snapshot. Требования прежних разделов про строгий scan budget/автоинвалидацию применимы только к provider, который это действительно поддерживает.

Если измерения покажут, что нужен автоматический bounded обход любого мира без app bookkeeping, создаём отдельную маленькую задачу на общий публичный API core. Полный `/debug` subsystem, extra catalogs и hot-path hooks не являются входным требованием разработки.

**Актуальное состояние:** реализованы adapter/protocol/Chrome screens, native sources, fixtures и packaging gates. По последнему запросу пользователя ручной Chrome review перенесён с первой вертикали на конец разработки. Evidence и открытые manual/release критерии ведутся в [отчёте реализации](implementation-status.md); отдельные контекстные файлы не требуются.

### 20. Полный функционал и implementation plan

По уточнению пользователя целимся в **полный продукт по этому ТЗ**, а не в завершение на MVP. В [implementation plan](chrome-devtools-implementation-plan.ru.md), редакция 4, перечислены **38 самостоятельных задач** с dependencies/scope/DoD/checks для всех обязательных экранов и runtime capabilities. Прежние 108 технических частей сохранены как вложенные чеклисты, не отдельные назначения. Первая рабочая версия даётся пользователю для проверки в Chrome; после feedback разработка продолжается до полного release candidate.

Обязательный финальный набор: Worlds/Stats; Entities с columns/pin/numeric/Multi; relation lists/graph; advanced Queries с relation/neighbor AST, count/progress и remappable presets; Resources; State Explorer и observed differences; точный State dispatch log; Events channels/history, включая подключённые internal sends; Systems metadata/actual invocation profiling; Settings/storage/light-dark/density/a11y/responsive; Main и поддерживаемые known-frame targets; dev/prod интеграция Vite/esbuild/webpack, SSR/HMR/dispose, bounded diagnostics и измеренный overhead/cleanup. Все source scopes и недоступные данные обозначаются честно.

Различать **обязательную реализацию** и **opt-in включение**: event/state capture и profiling входят в полный продукт, но выключены в приложении по умолчанию. Отсутствие registration у конкретного consumer — допустимое empty/unsupported состояние, а отсутствие реализованного adapter/view/теста — незавершённая функция. Полный релиз не может содержать незакрытые вкладки-заглушки вместо заявленного функционала.

Дополнительная проверка текущего TS-кода выявила конкретные gaps: `world.update/late` делают state dispatch внутри, а `takeBatch` сбрасывает dirty ещё до отправки; state-generated события идут через core send. Поэтому app helper/polling не даёт автоматически точный журнал всех этих операций. T24 сначала доказывает app-owned coverage; T26 фиксирует evidence и минимальный контракт, T27/T28 закрывают точную dispatch/send observation provider-ом либо узким публичным observer/injection API core. Core не получает зависимости от DevTools/protocol/Chrome; callbacks failures не меняют semantics, production не подключает sinks/runtime, стоимость generic primitive измеряется отдельно.

T29 закрывает bounded entity/link paging, только если внешние providers не обеспечивают agreed workloads. T30 — дополнительная exact dirty-mark capability; dispatch log не объявляется полным field-write trace. Worker transport, произвольные same-URL iframe identities, game editing и renderer integration остаются вне изначального ТЗ; слово «полный» не выдаёт их за поддерживаемые.

Изначально пользовательская приёмка планировалась в **T09** и **T38**; по актуальному запросу пользователя Chrome проверяется после всей реализации. Обязательны runtime-backed fixtures всех функций, A01–A25 applicability matrix, dev/prod outputs всех поддерживаемых toolchains (T36), performance/memory/trust-boundary reports (T37) и воспроизводимый setup из packed packages. Source/npm/Chrome/docs release действия перечислены в чеклисте T38 и не являются side effects анализа или тестов.

Статус: проектирование и планирование. Runtime/extension код ещё не реализован; source repository содержит текстовые документы.
