# ForgeECS DevTools — полный план реализации

Редакция 5, 2026-12-29. **38 самостоятельных задач** вместо 108 микро-карточек. Все технические подробности сохранены во [вложенных чеклистах](chrome-devtools-work-checklists.ru.md). Чеклисты не назначаются как ещё одна очередь задач.

Статус: адаптер, native core sources, все восемь экранов, fixtures и packaging реализованы; проходят автоматическую проверку. Полная Chrome/performance/accessibility приёмка и внешние npm/Store releases не закрыты. По актуальному запросу пользователя браузерная проверка выполняется им после разработки. Подробные статусы и evidence: [implementation status](implementation-status.md); интерфейсы и acceptance cases: [ТЗ](chrome-devtools.ru.md).

## Цель и архитектура

Отдельный `forge-ecs-devtools` содержит:

- `packages/devtools` — npm `@forge-ecs/devtools`: явная регистрация миров/типов/state/resources, projectors/providers, безопасные snapshots и диагностические источники.
- `packages/devtools/src/protocol` и pure export `/protocol` — wire DTO, validators, limits; Chrome UI не импортирует core/runtime.
- `apps/chrome` — MV3 DevTools panel, transport, scheduler и экраны.
- `fixtures` — воспроизводимые development/production/SSR и browser acceptance приложения.
- `docs` — архитектура, ТЗ, план, чеклисты, интеграция и измеренные ограничения.

Начинаем с публичного API ForgeECS и explicit app metadata. Основная библиотека не зависит от DevTools. Обязательного `core/debug` пакета нет; точечные изменения core допускаются только после доказанного API gap, отдельного контракта и проверки стоимости/семантики.

Development подключает adapter guarded dynamic import. Production по поддерживаемой recipe не содержит DevTools runtime/instrumentation modules и не регистрирует bridge, sinks, timers или rings. Обычный import ничего не регистрирует; SSR не обращается к DOM. Общие optional primitives core, если понадобятся, измеряются отдельно — нулевые дополнительные bytes/branches не обещаются.

Entity query-source существующего core может материализовать полный cache. Лимит ответа не является CPU budget. Для строгого bounded scan нужен проверенный paged provider; tracked subset не выдаётся за весь мир. Аналогично public targets/sources могут копировать все links. Не читать private storage и не monkeypatch-ить gameplay методы.

Полный scope: все read-only экраны ТЗ, numeric/Multi/relations, advanced Queries/presets, Resources/State, exact dispatch/send diagnostics, system profiling, settings/accessibility, поддерживаемые frames, dev/prod и выпуск. Game editing, renderer picking, pause/step и worker transport не добавляются молча: они не входили в исходное ТЗ.

## Как выполнять задачи

- По актуальному запросу пользователя работают три implementation-сабагента `gpt-6-luna`, reasoning `medium`; интеграционные gates и публикации ведёт интегратор.
- Одна задача даёт законченную проверяемую возможность: связанные DTO/reader/UI/tests можно менять вместе в обозначенной области.
- Перед началом читать карточку, соответствующий чеклист и актуальный protocol. Согласовать точный список файлов; manifests/lockfile/shared exports/composition root имеют одного владельца.
- Если нужны несвязанные изменения, исполнитель возвращает blocker интегратору, а не расширяет scope сам. Баги общей приёмки возвращаются владельцам функций.
- Core-файл редактируется только одним исполнителем одновременно. Native observer не зависит от wire types/Chrome и не меняет gameplay при ошибке диагностики.
- Каждая сдача содержит поведение, файлы, выполненные проверки и ограничения. Статусы: todo → in_progress → review → done; blocked отдельно.
- T09 — исторический checkpoint первой вертикали. По последнему запросу пользователя разработка продолжается до полного функционала без паузы на T09; ручная Chrome-проверка объединена с итоговой приёмкой T37/T38.
- Код и automated checks отделены от ручной приёмки и внешних releases. Актуальная таблица статусов — в [implementation status](implementation-status.md).

## Foundation и первая browser-вертикаль

### T01 — Публичный API и архитектура адаптера

- **Зависит:** нет.
- **Результат:** небольшой consumer prototype доказывает explicit definitions + public entity/state reads, позднее подключение и lifetime validation. Выбраны manual query-source и bounded provider contracts.
- **Границы:** adapter ADR/prototype/fixtures, без изменений core и без панели.
- **Приёмка:** dense/sparse costs измерены, unknown composition обозначена, private casts/автоматическая discovery не используются; реальные gaps записаны для T26.

### T02 — Workspace отдельного репозитория и package exports

- **Зависит:** T01.
- **Результат:** runtime package, private Chrome app, fixtures и scripts собираются; ESM/types и pure `/protocol` entry определены.
- **Границы:** workspace/manifests/TS/build/test configs, skeleton модулей; владелец — интегратор.
- **Приёмка:** cold Node import без browser globals, peer core не embedded dependency, versions pinned; публикация npm не side effect build.

### T03 — Базовый протокол и валидация

- **Зависит:** T02.
- **Результат:** session/world/entity IDs, request/response envelopes, errors/capabilities/caps, initial operations и строгие validators.
- **Границы:** pure protocol types/schema/fixtures, без UI/core imports.
- **Приёмка:** JSON roundtrip, integer/range/depth/bytes validation, stale scopes/unknown operations и protocol mismatch различимы.

### T04 — Регистрация миров, типов и lifecycle

- **Зависит:** T03.
- **Результат:** explicit attach/detach, known type/state/resource metadata, projectors, stable debug IDs и world summaries; одна typed integration recipe.
- **Границы:** registry/definitions/identity/attach/world adapter.
- **Приёмка:** disabled/bare import не создаёт bridge; duplicate labels, reset/reuse/dispose/HMR не подменяют identity; registration не вызывает factories и не повторяет gameplay registration.

### T05 — Источники сущностей и basic filters

- **Зависит:** T04.
- **Результат:** public-query и paged-provider sources, basic all/none/any, cursors/coverage/cost и source revision.
- **Границы:** entity source/filter/page adapter.
- **Приёмка:** empty semantics, partial/0-match progress, stale cursor/handle, unknown total; page size 100 не объявляется пределом полного query scan.

### T06 — Безопасные snapshots и runtime inspector

- **Зависит:** T04.
- **Результат:** bounded detached ValueNodes, object/tag inspection и allowlisted dispatcher; только known composition, selected sections по запросу.
- **Границы:** serializer/entity inspection/bridge dispatch.
- **Приёмка:** cycles, getters/toJSON/proxy errors, huge values и byte/node caps; no mutation/codec invocation, stale entity и unsupported values отображаются корректно.

### T07 — Chrome transport и polling

- **Зависит:** T02, T03.
- **Результат:** MV3 panel bootstrap, main-frame eval transport, visible-only single-flight scheduler, backoff/navigation/reconnect.
- **Границы:** Chrome manifest/devtools page/transport/scheduler; root configs у интегратора.
- **Приёмка:** fixed expression + validated JSON, no bridge и protocol errors, coalesced Refresh, поздние ответы отбрасываются; UI timeout не объявляет page JS отменённым.

### T08 — Оболочка панели и базовый Entities UI

- **Зависит:** T03, T07.
- **Результат:** world picker/status/Refresh, virtualized entity table/basic filters, общий read-only value tree и inspector.
- **Границы:** shell/common table/value tree/basic Entities.
- **Приёмка:** keyboard/narrow layout, empty/error/stale/outside-filter/tombstone; ID reuse не меняет selection, UI не импортирует core/runtime и не содержит mutation buttons.

### T09 — Первая рабочая версия и проверка пользователем

- **Зависит:** T05, T06, T07, T08.
- **Результат:** runnable two-world fixture, Vite dev/prod/SSR/HMR checks, packed initial consumer, unpacked Chrome artifact и инструкция; пользователь проверяет первый workflow.
- **Границы:** интеграция первой вертикали, базовый CI/pack/check scripts и browser-review checklist. Ведёт интегратор; code fixes возвращаются T01–T08.
- **Приёмка:** world → filter → inspect → delete/reuse/reset → reconnect работает; production без bridge/runtime chunks, unconditional-import negative control ловится. Feedback пользователя записан отдельно от auto tests; после него работа продолжается.

## Полноценные данные, запросы и интерфейсы

### T10 — Протокол полного функционала

- **Зависит:** T03.
- **Результат:** feature DTO/capabilities для numeric/Multi/relations/Queries/resources/state/streams/systems/stats и source/provenance/outcomes.
- **Границы:** только pure protocol; связанные схемы/fixtures проверяются и замораживаются по feature внутри задачи.
- **Приёмка:** basic client совместим либо major mismatch явный; нет функций/live buffers в wire, unknown ≠ zero, Observed/Dispatch/Mark и send outcomes различимы.

### T11 — Колонки, pin и история выбора Entities

- **Зависит:** T08, T09.
- **Результат:** column picker/layout, presence/scalar paths/Show data, pin, bounded Back/Forward и Copy loaded selection.
- **Границы:** Entities columns/selection; не менять query membership.
- **Приёмка:** long/duplicate names, missing paths, epoch/session/world switch; pin — только UI, нет игровых lock/visibility команд.

### T12 — Worlds и Stats

- **Зависит:** T04, T05, T09, T10.
- **Результат:** world/catalog UI, доступные counters/metrics с единицами/coverage, on-demand incremental count и переходы к Entities/Events.
- **Границы:** stats reader + Worlds/Stats view.
- **Приёмка:** partial/cached/versioned counts, bounded provider progress, unavailable capacity/memory не выдумывается; entityCount не сканируется скрыто каждый poll.

### T13 — Numeric inspector

- **Зависит:** T06, T09, T10.
- **Результат:** schema-aware reader и numeric table/columns, scalar types/raw values/formatting, explicit caps.
- **Границы:** numeric adapter + entity numeric view.
- **Приёмка:** f32/integer ranges, missing/stale component, many columns; borrowed buffers копируются внутри lifetime, storage остаётся attached.

### T14 — Multi inspector и пагинация

- **Зависит:** T06, T09, T10.
- **Результат:** bounded Multi pages/count/revision и record details UI без чтения всех values.
- **Границы:** Multi adapter + inspector.
- **Приёмка:** отсутствующая Multi не создаётся чтением, mutation/reorder инвалидирует выбор; index не объявляется стабильным ID, unknown totals/truncation видны.

### T15 — Relations: чтение и навигация

- **Зависит:** T06, T09, T10.
- **Результат:** outgoing/incoming reader/list, metadata/policies и переход по полному handle.
- **Границы:** relation read adapter + list inspector.
- **Приёмка:** stale targets, same IDs разных worlds, missing inverse provider, huge fanout; output caps не скрывают стоимость полного public targets/sources copy.

### T16 — Ограниченный relation graph

- **Зависит:** T15.
- **Результат:** bounded BFS/graph DTO и navigable graph с depth/fanout/nodes/edges controls и list fallback.
- **Границы:** traversal + graph view.
- **Приёмка:** cycles/self-edge/diamond dedup, truncation/progress, keyboard navigation; underlying provider cost и graph limits указаны отдельно.

### T17 — Advanced Queries: AST и исполнение

- **Зависит:** T05, T09, T10, T15.
- **Результат:** logical/relation/neighbor AST, validated target scopes, execution/count/cursor contract и явная стоимость source.
- **Границы:** query validators/compiler/executor, без JS predicate input.
- **Приёмка:** core semantics/equivalence, empty operators, depth/node/work caps, stale/unresolved targets fail closed; exact/partial count различаются.

### T18 — Advanced Queries: builder и результаты

- **Зависит:** T08, T17.
- **Результат:** nested operator editor, searchable pickers, Run/Count/Auto run, draft/result separation и общий entity inspector.
- **Границы:** Queries builder/results UI.
- **Приёмка:** keyboard editing, stale draft/results, explicit graph direction, slow responses/invalidation, on-demand count и source provenance.

### T19 — Локальные настройки, saved views и remap

- **Зависит:** T03, T11, T18.
- **Результат:** versioned bounded local storage, saved query/layout presets, validated import/export и project-key remap.
- **Границы:** storage/preset codec + preset UI; manifest permissions у интегратора.
- **Приёмка:** corrupt/quota/unavailable/migration/reset, no game payload persisted по умолчанию; unresolved types/targets не расширяют запрос и не угадываются по runtimeId/name.

### T20 — Resources inspector

- **Зависит:** T04, T06, T09, T10.
- **Результат:** registered resource catalog, presence/read/projected sections и searchable list/detail UI, state-alias navigation.
- **Границы:** Resources adapter + view.
- **Приёмка:** opaque services/getters/functions/cycles, throwing projector, alias/replacement/undefined semantics; list не снимает все payloads и не вызывает codec.write.

### T21 — State Explorer

- **Зависит:** T04, T06, T09, T10.
- **Результат:** explicit StateDef reader и Explorer с All/Dirty/Pinned, sections/unsigned mask/version/data/projectors.
- **Границы:** State read/metadata + Explorer UI.
- **Приёмка:** clean с новой version, mutable без marking, default/unknown/sign-bit masks, missing/replaced handle; actions/runtime context не сериализуются, чтение не вызывает clearDirty.

### T22 — Observed state differences

- **Зависит:** T21, T23.
- **Результат:** сравнение двух ограниченных captured DTO, bounded observations/highlight и честная provenance.
- **Границы:** observed sampler/comparison + view integration.
- **Приёмка:** unchanged version не доказывает unchanged data; uncaptured/truncated paths not comparable, intermediate writes могут быть пропущены; observation time не runtime frame.

## Диагностика и минимальные API gaps

### T23 — Диагностические streams: ring, lease и чтение

- **Зависит:** T06, T07, T09, T10.
- **Результат:** общий bounded detached ring, sequence/gaps/drops, owner/lease/start/renew/stop/cleanup, filtered read/progress и scheduler integration.
- **Границы:** streams runtime; consumer-specific history UI отдельно.
- **Приёмка:** record/page/byte units различимы, oversized/0-match/wrap, hidden panel expiry, competing writers, dispose; Pause view/Stop recording/Clear view имеют разную семантику.

### T24 — App-side State/Events capture и channel metadata

- **Зависит:** T21, T23.
- **Результат:** explicit app dispatch-boundary capture, event emission wrapper, channel definitions/stats/provenance; registered scope без ложной полной discovery.
- **Границы:** app-owned capture helpers/fixtures, без monkeypatch/retaining receiver.
- **Приёмка:** attempted/completed/failed/rollback, no receivers/clone errors, direct/internal sends не появляются вымышленно; wrapper после world.update не выдаётся за exact pre-clear dispatch log.

### T25 — System registration и invocation wrappers

- **Зависит:** T04, T09, T10, T23.
- **Результат:** registration metadata и opt-in wrappers functions/objects/definitions, lifecycle/context isolation, rate-limited/once/event helper integration.
- **Границы:** registration/instrumentation helpers, без private factory symbols и SystemRegistry.entries.
- **Приёмка:** this/args/return/throw/init/destroy и order сохранены; actual inner calls отличимы от skipped wrapper checks, same function registrations имеют разные IDs.

### T26 — Подтверждённые API gaps: минимальные контракты

- **Зависит:** T01, T24, T25.
- **Результат:** ADR/evidence для auto State dispatch, internal event sends и bounded enumeration; выбран минимальный typed provider/observer/injection contract.
- **Границы:** решения интегратора и failing acceptance fixtures; не общий debug framework внутри core.
- **Приёмка:** точные core callsites/semantics/cost определены; callbacks не меняют gameplay, нет core→DevTools dependency. T27–T30 закрываются реальной capability либо evidence эквивалентного provider, не переименованием polling.

### T27 — Точный State dispatch source

- **Зависит:** T21, T23, T26.
- **Результат:** exact auto update/late/manual dispatch stream с batch mask/identity и commit/rollback outcome, через доказанный provider или узкий core seam.
- **Границы:** State source binding и минимальный native seam/tests при необходимости; один владелец core-файла.
- **Приёмка:** send/observer failure, reentrancy, new dirty during dispatch/restore; disabled source не создаёт records/closures, production impact измерен. Это batch history, не каждый field write.

### T28 — Event send source, включая внутренние sends

- **Зависит:** T23, T24, T26.
- **Результат:** direct/EventBus/state sends через native observer/provider без удерживающего receiver, bounded payload и send outcomes.
- **Границы:** Events source binding и узкий native seam/tests при необходимости.
- **Приёмка:** no-receivers/clone failures/reentrant/observer errors, reset/dispose; completed send не означает обработку всеми receivers; native+app sources не удваивают записи молча.

### T29 — Bounded entity/relation providers при необходимости

- **Зависит:** T05, T12, T15, T17, T26.
- **Результат:** agreed workloads получают настоящий maxVisited/cursor/version для slots/edges; внешний provider предпочтителен, generic core paging только при подтверждённом gap.
- **Границы:** entity и link paging одной read-only подсистемы, с последовательными изменениями общего core-файла.
- **Приёмка:** sparse/high-water/0-match/mutating worlds, huge fanout/cycles; scanned work реально bounded, storage не выходит наружу, existing query/relation semantics не меняются.

### T30 — Дополнительная dirty-mark capability

- **Зависит:** T27.
- **Результат:** optional explicit mark source или documented unsupported capability; она отделена от обязательного точного dispatch source.
- **Границы:** app write wrappers/узкий hook по evidence и отдельный provenance.
- **Приёмка:** patch/set/markChanged coverage, no-op/repeated mark/clear/rollback; mutable bypass не реконструируется. Не добавлять hot-path work ради невыбранной capability.

### T31 — State Change Log

- **Зависит:** T21, T22, T23, T27.
- **Результат:** list/details/filters, Explorer↔Log, sequence/time/frame/source/outcome/gaps, grouping шумных streams и bounded copy.
- **Границы:** State log UI + presentation aggregation.
- **Приёмка:** Observed/Dispatch/Mark badges, реальные captured entries, missing old/frame/source честны; overwrite/selection/jump-to-latest, Pause/Stop/Clear semantics корректны.

### T32 — Events Channels и History

- **Зависит:** T23, T24, T28.
- **Результат:** channel list/stats и history controls, payload details/explicit entity links, counters/outcomes/source scope.
- **Границы:** Events UI на runtime streams, без игровых send commands.
- **Приёмка:** declared-but-unused/global-only metrics, no pre-capture history, non-entity payload/stale links, failed/overwritten records; internal capture fixture обязателен.

### T33 — Systems profiling и UI

- **Зависит:** T10, T23, T25.
- **Результат:** bounded timing samples/read API, metadata/execution-order view и opt-in profiling с Last/Mean/Max/calls/window.
- **Границы:** samples/read adapter + Systems panel.
- **Приёмка:** actual callback/inner timing, exceptions/rate limiting/factory coverage, unobserved ≠ 0 ms; sync callback время не GPU/async/frame, percentages только с корректным знаменателем.

## Интеграция и полный выпуск

### T34 — Frame/world targets и reconnect

- **Зависит:** T07, T08, T09, T10.
- **Результат:** Main и explicit known frameURL targets, handshake identity verification, selector и scope invalidation.
- **Границы:** target transport + selector; не универсальная frame discovery.
- **Приёмка:** same/different URLs, redirects/reload и slow stale replies; неподтверждённая уникальность → ambiguous/unknown, workers/isolated contexts не имитируются.

### T35 — Themes и Settings UI

- **Зависит:** T11, T19, T23.
- **Результат:** system/light/dark, density/font/reduced motion, refresh/page/format/foldout/capture settings, effective caps и scoped reset.
- **Границы:** shared theme tokens и Settings view; владелец shared CSS один.
- **Приёмка:** contrast/focus, persistence/errors/defaults, host caps не повышаются UI; persisted record flag не включает capture после reload, Reset не меняет мир.

### T36 — Полная dev/prod совместимость

- **Зависит:** T09, T23, T27, T28, T29, T30, T33.
- **Результат:** Vite/esbuild/webpack recipes и output checkers для полного adapter/capture набора; SSR/HMR/dispose/lease cases.
- **Границы:** compatibility fixtures, build-output/metafile/stats checks; интегратор владеет configs.
- **Приёмка:** все chunks/maps/externals проверены, negative controls ловятся; production No bridge/no runtime/sinks/wrappers, dev работает. Native generic primitive delta учитывается отдельно.

### T37 — Полная приёмка, performance, memory и accessibility

- **Зависит:** T11, T12, T13, T14, T16, T18, T19, T20, T21, T22, T29, T31, T32, T33, T34, T35, T36.
- **Результат:** полный A01–A25 report, runtime-backed browser scenarios всех views, City/equivalent walkthrough, measured overhead/cleanup и keyboard/responsive/light-dark audit.
- **Границы:** интеграционный gate, ведёт интегратор. Проверки выполняются по группам чеклиста; исправления возвращаются функциональным владельцам, а не превращаются в массовый рефакторинг.
- **Приёмка:** versions/hardware/seed/workloads зафиксированы, frame metrics только при app frame hooks, adapter retention после cleanup отсутствует, no arbitrary code/HTML/commands из page payload; real Chrome smoke, не только mocks.

### T38 — Packaging, документация и выпуск

- **Зависит:** T37.
- **Результат:** clean tarball consumer, compatible versions/exports, extension zip, полный quick start/reference/UI/capture guide, full release candidate и вторая пользовательская приёмка; затем отдельные source/npm/Chrome/docs release действия.
- **Границы:** интегратор. Packaging/docs/release steps — чеклист одной итоговой поставки; внешние публикации не запускаются тестами и не выдаются за завершённые заранее.
- **Приёмка:** все обязательные функции работают на runtime-backed fixtures, нет вкладок-заглушек; чистая установка воспроизводит docs/dev/prod workflow. Submitted/pending/published различаются. Создание source repo с планами сейчас не закрывает эту продуктовую задачу.

## Очерёдность и checkpoints

| Этап | Задачи | Условие перехода |
| --- | --- | --- |
| Foundation | T01–T08; T10 можно готовить независимо от UI review | Заморожены interfaces и первая вертикаль проходит интеграцию |
| Первая вертикаль | T09 | Artifacts и automated gates готовы; пользовательский Chrome review перенесён на конец разработки |
| Полные данные/UI | T11–T21, T23 | End-to-end функции по registered scope; query/preset/storage dependencies соблюдаются |
| Capture/gaps | T24–T30; T22 после T21/T23 | Достоверные sources, доказанные gaps закрыты без fake history |
| Остальные экраны | T31–T35 | Рабочие log/profiling/frames/settings, не stubs |
| Полная приёмка | T36–T37 | Все supported build/browser/performance/memory/a11y scenarios |
| Поставка | T38 | Полный пользовательский review и проверенные release artifacts |

Таблица этапов не заменяет точные зависимости карточек. T10/T19/T23 могут быть готовы раньше соседних UI задач; считать порядок номеров строгим линейным расписанием нельзя.

## Детали, источники и учёт

Все 108 прежних технических частей сохранены как [чеклисты 38 задач](chrome-devtools-work-checklists.ru.md). Это не 108 дополнительных назначений. API/семантика уточняются в соответствующей задаче, а не теряются при укрупнении.

C# StaticECS/Unity patterns и границы переносимости разобраны в ТЗ. Development guard и HMR основываются на [Vite env](https://vite.dev/guide/env-and-mode) и [HMR API](https://vite.dev/guide/api-hmr); conditional exports — [Node packages](https://nodejs.org/api/packages.html#conditional-exports). Фактическая совместимость доказывается fixtures, не ссылками на документацию.

Source repository содержит реализацию и документацию, npm/Chrome Web Store публикации пока не выполнены. NOTES_CONTEXT не создаётся; состояние задач ведётся в этом плане и [отчёте реализации](implementation-status.md).
