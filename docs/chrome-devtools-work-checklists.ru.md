# Технические чеклисты к 38 задачам ForgeECS DevTools

Это подэтапы и критерии проверки основных задач [implementation plan](chrome-devtools-implementation-plan.ru.md), а не отдельная очередь назначений. Одна основная задача сдаётся целиком с рабочим результатом. Реализация и автоматические проверки выполнены в объёме [отчёта реализации](implementation-status.md); чеклист остаётся контрактом для ручной приёмки, а не утверждением, что каждый browser/release критерий уже проверен.

## T01 — Публичный API и архитектура адаптера

### prototype на публичном API без изменений core

- **Scope:** existing core consumer, explicit definitions registry, object/tag/state reads, public query-source и paged-provider fixture; одно ADR, без панели и core правок.
- **DoD:** доказана достаточность public has/read/state.get для registered types; описаны неполная discovery и стоимость query materialization; выбран режим первой Entities вертикали.
- **Checks:** поздняя debug registration известных типов, stale generation/epoch, объём/время query-source на dense/sparse world, provider progress. Если есть blocker, отдельная точечная core-gap карточка с доказательством необходимости.

## T02 — Workspace отдельного репозитория и package exports

### scaffold отдельного devtools workspace

- **Scope:** новый local repo `forge-ecs-devtools`, package/workspace/TS/build/test configs, `.gitignore`, AGENTS и task docs, структура workspace из основного плана. Workspace scaffold не включает продуктовый npm/store release.
- **DoD:** runtime ESM/types и pure `/protocol` entry, private Chrome app/fixtures; зафиксированы scripts и ownership. Версии dependencies проверены и pinned совместимо; core — peer, не embedded copy.
- **Checks:** package build/typecheck, чистый import обоих entries в Node без browser globals; пока без регистрации/реального ECS.

## T03 — Базовый протокол и валидация

### identities, envelopes и ошибки protocol v1

- **Scope:** `packages/devtools/src/protocol/{identity,envelope,errors,version}.ts` и тесты. Никаких core imports.
- **DoD:** session/world/entity handle, requestId, snapshot metadata, typed success/error, protocol major/minor; unknown/stale errors различимы.
- **Checks:** type tests, roundtrip JSON, wrong session/world и non-integer IDs; symbol/Entity reference не допустимы в wire DTO.

### DTO первой вертикали и limits

- **Scope:** protocol operations `handshake/listWorlds/describeWorld/listDescriptors/listEntities/inspectEntity`, presence AST all/none/any, ValueNode, caps; tests/fixtures.
- **DoD:** capabilities/unknown counts, opaque cursor, sourceKind/coverage/cost и source revision, partial scan/hasMore для paged provider, truncation/errors в value tree. Numeric/Multi пока explicit unsupported/metadata, не ложные object previews. Provider revision, adapter registry revision и core structural version не взаимозаменяемы.
- **Checks:** валидные fixtures всех empty/stale/partial состояний и compile-time narrowing. До сдачи freeze этих DTO для runtime и UI.

### runtime validators входов и ответов

- **Scope:** `protocol/validate.ts`, bounded validation helpers/tests; не менять UI/runtime.
- **DoD:** allowlisted operations/args, depth/node/string/byte limits; incoming page result проверяется как недоверенный; version mismatch до обработки data.
- **Checks:** malformed/oversized payload, unknown op, prototype-named keys, deeply nested AST и stale handles. Не валидировать безлимитным recursive walk.

## T04 — Регистрация миров, типов и lifecycle

### registry типов, resources/state и projectors

- **Scope:** `runtime/definitions.ts`, typed registration helpers/tests в новом repo.
- **DoD:** explicit entityTypes/states/resources, labels/projectors, local debug IDs и registry revision; metadata не регистрирует gameplay типы в core. Coverage явно known subset.
- **Checks:** одинаковые имена, повторная registration/detach, unused definitions, отсутствующий в World тип — отдельное состояние; никаких factory/codec вызовов.

### lifetime resolver на публичных handles

- **Scope:** `runtime/identity.ts`, lifecycle integration helpers/tests.
- **DoD:** session/world mapping, существующие GID/isAlive/resolve проверки; явный detach/reset/provider revision без доступа к private epoch. Не конструировать актуальную generation из одного id.
- **Checks:** reused ID, wrong world/session, load/reset, disposed-before-import; snapshot не ссылается на старый lifecycle.

### форма явной debug registration по мотивам C#

- **Scope:** adapter integration example и registration contract/tests в новом repo; core не менять.
- **DoD:** один explicit attach с world, known entity types, state/resource metadata и optional source/projectors; app-side lifecycle cleanup; declarations не регистрируются заново в gameplay. События/state history заявляют только реально instrumented scope.
- **Checks:** late attach known definitions, unused declared debug types, missing registration/unknown coverage, public reads без factory/codec; runtime import исключается production gate T09.

### explicit attach/detach и registry

- **Scope:** `runtime/registry.ts`, `runtime/attach.ts`, lifecycle tests; public index интегрирует владелец T02.
- **DoD:** disabled/no explicit opt-in ничего не регистрирует; одинаковые labels имеют разные worldIds; session ownership; idempotent detach; глобальный entry появляется только при attach и удаляется после последнего detach владельца.
- **Checks:** bare import, disabled attach, server import, two worlds, repeated cleanup, already-disposed world, HMR-style detach/reattach. Не wrapping/monkeypatch world methods.

### Worlds и descriptor adapter

- **Scope:** `runtime/worlds.ts`, `runtime/descriptors.ts` и tests.
- **DoD:** registered debug catalog DTO, capability availability/coverage, debug IDs в scope сессии, lifecycle; count unknown/cached вместо полного scan каждый poll. Declared/confirmed-present/unknown различимы; registry не выдаётся за полный catalog World.
- **Checks:** duplicate labels/type names, поздний attach, disposal/replacement, bounded catalog; вывод counted/unknown не подменяется нулём.

## T05 — Источники сущностей и basic filters

### источники Entities и честные budgets

- **Scope:** `runtime/sources/{public-query,paged-provider}.ts`, source contract/tests.
- **DoD:** manual public-query mode с materialization warning и собственным snapshot token; paged provider с maxVisited/continuation/version; tracked subset не выдаётся за whole world. Public-query page — часть captured списка с timestamp, newly created entities появятся после Refresh; cached handles перепроверяются перед чтением. Автоматическую structural invalidation без provider/version API не обещать.
- **Checks:** public-query full-scan cost отмечена; 0-match progress, provider caps, reset/dispose, неполная tracking registration. Source validation выполняется до выдачи rows.

### Entities pages и basic filters

- **Scope:** `runtime/entities.ts`, `runtime/presence-filter.ts`, tests.
- **DoD:** all/none/any по registered descriptor IDs, source cursor связан с query fingerprint/source revision, row previews bounded; whole-world и tracked subset scopes различимы. Public-query cost warning сохраняется.
- **Checks:** empty all/none/any, unknown/unregistered definition, partial 0-match provider page, invalidation; maxRows 100 не называется пределом полного query scan.

## T06 — Безопасные snapshots и runtime inspector

### безопасный bounded value serializer

- **Scope:** `runtime/serialize.ts` и тесты, без UI/registry изменений.
- **DoD:** detached ValueNodes, бюджеты во время построения; own data descriptors, cycles/reference IDs; getters/toJSON/custom iterators не вызываются автоматически. Numeric пока unsupported либо explicit registered schema reader, не generic getter walk.
- **Checks:** throwing getter, cycle, huge nested arrays/strings, undefined/NaN/bigint, proxy errors, byte/node/depth caps; не изменяет исходные values.

### entity inspector adapter

- **Scope:** `runtime/inspect.ts` и tests.
- **DoD:** full handle resolution, known registered composition/object/tag sections через public has/read, explicit truncated/unsupported/stale; выбранные поля отдельно от списка. Missing debug definition не означает отсутствующий runtime component.
- **Checks:** reused ID не подменяет entity, epoch reset, removed component, many components budget; detached snapshots не меняются вслед за миром.

### allowlisted bridge dispatcher

- **Scope:** `runtime/bridge.ts` и tests; attach composition меняет интегратор.
- **DoD:** fixed bridge key, negotiated versions/caps, validated requests/responses, ограниченные typed errors; никаких пользовательских expressions/telemetry.
- **Checks:** unknown op, malformed args, wrong session, unsupported capability, serializer failure; безопасный response cap. Untrusted payload не становится extension command.

## T07 — Chrome transport и polling

### MV3 DevTools panel bootstrap

- **Scope:** `apps/chrome/{manifest.json,devtools.html}`, `src/devtools.ts`, panel HTML; manifest/build composition — один владелец.
- **DoD:** одна ForgeECS panel, packaged local assets, minimal devtools_page; без host/debugger/content-script/service-worker требований для main-frame polling.
- **Checks:** unpacked extension load и открытие panel. Никакого runtime ECS и лишних будущих вкладок в этой задаче.

### main-frame transport

- **Scope:** `apps/chrome/src/transport/*` с fake Chrome API tests.
- **DoD:** inspectedWindow.eval с фиксированным allowlisted expression и validated JSON args, проверка ответа, различение no bridge/protocol error/exception; нет произвольного eval input.
- **Checks:** кавычки/HTML/unknown payload, absent bridge, navigation error; target всегда текущий inspected tab/main frame. Wire payload не маршрутизирует tab/frame.

### single-flight scheduler и reconnect

- **Scope:** `src/scheduler/*` и deferred-response tests.
- **DoD:** visible-only polling, refresh coalescing, backoff, scope/revision invalidation, stale reply discard; timeout не делает вид, что page eval отменён.
- **Checks:** hide/show, manual refresh storm, slow eval, world/query change, navigation; максимум один in-flight request на target.

## T08 — Оболочка панели и базовый Entities UI

### shell и world selection

- **Scope:** `src/shell/*`, mock view tests; root composition у интегратора.
- **DoD:** navigation первого MVP, world picker, Refresh/Auto/status/age, connection states No bridge/No worlds/Disconnected/Incompatible; остальные sections явно unavailable.
- **Checks:** fixtures пустого/нескольких миров, duplicate label, keyboard focus, 400/700/1200 px. Не импортировать core/runtime в UI.

### Entities list и basic filter UI

- **Scope:** `src/entities/list/*`, mock view tests.
- **DoD:** virtualized rows, sticky identity, all/none/any chips, limit/cursor controls, `Shown/More/Unknown total`; source/coverage/cost warning видимы, колонки не влияют на membership.
- **Checks:** 100 rows/long names, empty/partial/stale page, clear filters, selection по full handle; current UI filtering не выдаётся за whole-world scan.

### общий bounded value tree

- **Scope:** `src/value-tree/*`, mock view tests.
- **DoD:** read-only ValueNode renderer, lazy раскрытие captured nodes, scalar/reference/error/truncation/unsupported badges, Copy captured value; никакого eval/innerHTML.
- **Checks:** unsafe-looking strings, deep/truncated tree, cycles, focus/keyboard, fixed node budgets. UI не инициирует unlimited expansion.

### entity inspector и selection lifecycle

- **Scope:** `src/entities/inspector/*` и mock view tests.
- **DoD:** summary, object components/tags, full handle copy, tombstone/outside filter, loading/error/old snapshot labels; no mutation buttons.
- **Checks:** deleted/reused ID, epoch/session replacement, change selection во время запроса; не показывать устаревшие details у нового selection.

## T09 — Первая рабочая версия и проверка пользователем

### development browser fixture

- **Scope:** `fixtures/vite-app/src/*`; config/dependencies у T02 integrator.
- **DoD:** два мира, простые components/tags, create/delete/reuse/reset/load controls; guarded dynamic attach с cleanup; кнопки fixture служат только проверке приложения.
- **Checks:** Vite dev handshake через bridge, expected Entities/filter/inspector DTO, отсутствие late attach после dispose. Это ещё не smoke настоящей extension.

### production bundle exclusion gate

- **Scope:** `scripts/check-production-bundle.*`, fixture production configs/tests; изменения configs — интегратору.
- **DoD:** автоматическая проверка всех outputs/import graphs/chunks/maps; devtools runtime и core debug entry не включены, нет unresolved external debug import. Production page не имеет bridge.
- **Checks:** normal production + custom MODE; отрицательный контроль unconditional dynamic import обязан провалить проверку. Core files/dependency остаются без изменений в adapter-first prototype.

### SSR и async/HMR lifecycle gate

- **Scope:** `fixtures/ssr-import/*` и lifecycle integration tests.
- **DoD:** server import безопасен; pending import после HMR/world dispose не регистрирует мир; cleanup повторяемый; ошибка optional debug chunk не останавливает gameplay.
- **Checks:** controlled deferred import, detach before resolution, reload/new session; нет leaked global/registry references.

### собрать первую вертикаль и проверить в Chrome

- **Scope:** panel composition root, runtime transport wiring, browser smoke fixture/report; не расширять features.
- **DoD:** unpacked extension: handshake → world → filter → inspector → delete/reuse/reset → reconnect. Production fixture показывает No bridge и проходит T09.
- **Checks:** ручной/автоматический Chrome smoke на зафиксированной версии; acceptance A01–A08/A20–A24 из ТЗ в применимой части, responsive/keyboard smoke. Тест fake chrome не считается этим gate.

### tarball consumer и CI gates

- **Scope:** package release build, declarations, pack scripts/CI; core/devtools version compatibility.
- **DoD:** отдельный consumer устанавливает packed core/devtools без workspace/source aliases; `/protocol` не тянет core/runtime; extension не содержит второй core; CI запускает production gate.
- **Checks:** NodeNext type+runtime import, browser dev/prod package consumer, sourcemap/assets check, license/provenance metadata. Публикация не часть этой карточки.

### tracked документация и инструкция первой проверки

- **Scope:** новый repo `docs/*`, AGENTS/README, integration recipe/troubleshooting.
- **DoD:** перенести актуальные локальные ТЗ/план/референсы в tracked docs нового repo; документировать supported bundler/Chrome/core version, dev-only attach, cleanup, ограничения P1.
- **Checks:** все ссылки и snippets проверены against actual exports; не заявлены State/Events/Systems capabilities, пока их нет. Remote creation/push/release — отдельный завершающий шаг с конкретным результатом.

### первая проверка пользователем в Chrome

- **Scope:** runnable dev fixture, unpacked extension build, короткая инструкция и checklist для пользователя; исходный browser UX review.
- **DoD:** пользователь может загрузить extension, открыть fixture, выбрать world, отфильтровать entity и проверить stale/reconnect. Версии/artifact paths и фактический feedback фиксируются в task docs; не отмечать user review пройденным только по автоматическим тестам.
- **Checks:** самостоятельный smoke интегратора перед передачей. После обратной связи устраняются замечания к общей структуре; уже независимые runtime-тесты можно готовить, но UI expansion не объявляется согласованным до review. Это checkpoint продолжения, не финальный MVP release.

## T10 — Протокол полного функционала

### протокол полного функционала

- **Scope:** `protocol/provenance.ts`, capability negotiation/fixtures; интегратор владеет exports/version.
- **DoD:** общая source/capture provenance, scope coverage, partial/unsupported/cost/outcome markers; migration/additive version policy. Feature DTO вынесены в отдельные T10, не одна большая задача.
- **Checks:** type/schema roundtrips, old-client negotiation и неизвестные additive capability fields; никакой runtime/core dependency в `/protocol`.

### protocol entity details

- **Scope:** `protocol/entity-details.ts` и fixtures/tests.
- **DoD:** numeric schema/value DTO, Multi pages/revisions/index identity, relation links/graph/caps и source cost; только wire-safe values/handles.
- **Checks:** typed-array не пересекает границу, unknown totals, truncation/stale edges, kind validation и scalar tags.

### protocol advanced Queries

- **Scope:** `protocol/query-ast.ts`, query page/count DTO и fixtures/tests.
- **DoD:** logical/relation/neighbor AST, validated target scopes, count exact/partial/progress и source revision; никаких function predicates.
- **Checks:** empty operator semantics, nested AST/limits, unresolved types/handles; совместимость basic P1 filters.

### protocol Resources/State read

- **Scope:** `protocol/resources-state.ts`, fixtures/tests.
- **DoD:** explicit registry metadata, current values/projected sections, aliases, dirty/version/unsigned section masks и comparable captured paths.
- **Checks:** absent vs unreadable, clean version change, unknown bits/undefined values, no actions/functions/live state refs.

### protocol streams и recording

- **Scope:** `protocol/streams.ts`, capture request/status DTO и fixtures/tests.
- **DoD:** event/state record kinds, sequence/session/lease/ownership, optional timestamp/frame/source/old values, attempts/outcomes/gaps/drop counters и read cursor.
- **Checks:** no-capture vs empty history, failed/rollback vs successful, stream identity collisions, record/filter/byte limits и no fabricated fields.

### protocol Stats/Systems

- **Scope:** `protocol/metrics-systems.ts`, fixtures/tests.
- **DoD:** measured metric provenance/units/availability, system registration/phase/order/lifecycle, bounded timing samples/scope/window; metadata не measurement.
- **Checks:** unknown ≠ zero, same label separate IDs, wrapper/inner domains и отсутствие frame denominator.

## T11 — Колонки, pin и история выбора Entities

### настройка колонок Entities

- **Scope:** `apps/chrome/src/entities/columns/*` и tests.
- **DoD:** searchable column picker, visibility/order, presence vs scalar paths, independent Show data, compact/composition/numeric presets; не сериализовать все значения ради picker.
- **Checks:** long/duplicate names, missing paths, column changes не меняют query membership; limits применяются к row previews.

### pin, история выбора и копирование

- **Scope:** `apps/chrome/src/entities/selection/*` и tests; общий selection contract меняет интегратор.
- **DoD:** pin только UI, bounded Back/Forward, full handle copy, Copy loaded selection; tombstone/outside filter и полный scope сохраняются.
- **Checks:** generation reuse, epoch/session/world switch, row reorder и selection eviction; никаких игровых lock/delete/visibility команд.

## T12 — Worlds и Stats

### Stats adapter и on-demand метрики

- **Scope:** `packages/devtools/src/runtime/stats/*` и tests.
- **DoD:** world/registered-type summary, presence/Multi-record/relation-edge counts при наличии bounded provider, on-demand incremental count с progress/version; snapshot build/bytes/drop metrics. Недоступные capacity/memory — unknown с причиной.
- **Checks:** дорогой entityCount не вызывается скрыто каждый poll, partial count не exact, registry coverage не полный catalog, отмена/инвалидация count.

### Worlds/Stats UI

- **Scope:** `apps/chrome/src/worlds/*` и tests.
- **DoD:** world cards, catalog kind/name filter, count/provenance/units, Calculate/Refresh, переход type→Entities и channel→Events.
- **Checks:** identical labels, 0/unknown/stale, long types, partial counts; числа от fake fixture не подменяют runtime data.

## T13 — Numeric inspector

### numeric reader

- **Scope:** `packages/devtools/src/runtime/numeric/*` и tests.
- **DoD:** known numeric schema/scalar types и detached bounded fields через public read/tryGet или explicit reader; borrowed columns копируются только в допустимом callback lifetime. Никакого transfer/live storage DTO.
- **Checks:** f32/integer ranges, missing component, stale lifetime, schema field limits и сохранённый attached buffer после inspection.

### numeric inspector/table

- **Scope:** `apps/chrome/src/entities/numeric/*` и tests.
- **DoD:** read-only scalar type/value table, selected columns и numeric view, formatting отдельно от raw copy, truncation видна.
- **Checks:** precision/NaN/Infinity markers, many columns, narrow layout; UI не пишет в buffers.

## T14 — Multi inspector и пагинация

### Multi reader и paging

- **Scope:** `packages/devtools/src/runtime/multi/*` и tests.
- **DoD:** has проверяется до multi access; length/get(index) читаются по page budget, без values() всего набора; index/cursor привязаны к source revision, отсутствующая Multi не создаётся чтением.
- **Checks:** empty/large/stale, mutation между страницами, row/node/byte caps; index не объявляется стабильным record ID.

### Multi inspector

- **Scope:** `apps/chrome/src/entities/multi/*` и tests.
- **DoD:** record count если известен, paged table/selected record details, invalidation/reload состояния, captured диапазон.
- **Checks:** delete/reorder records, truncated rows, неизвестный total и stale entity; обновление не переносит selection на другую запись молча.

## T15 — Relations: чтение и навигация

### relation readers

- **Scope:** `packages/devtools/src/runtime/relations/readers.ts` и tests.
- **DoD:** known relation metadata, outgoing/incoming handles через public API/provider, stale validation, single/many/delete policy; output caps отдельно от стоимости targets/sources.
- **Checks:** public targets/sources могут копировать все links — это отражено в cost metadata; missing inverse provider, cyclic/stale edges, wrong world и huge fanout.

### relation list inspector

- **Scope:** `apps/chrome/src/entities/relations/list/*` и tests.
- **DoD:** direction selector, relation policy/count/captured targets, full-handle navigation, partial/stale metadata и source warning.
- **Checks:** incoming/outgoing semantics, same numeric IDs разных worlds, removed target; navigation не выбирает reused entity.

## T16 — Ограниченный relation graph

### bounded traversal и graph DTO

- **Scope:** `runtime/relations/traversal.ts`, graph DTO adapter/tests.
- **DoD:** BFS/visited по полному handle, depth/fanout/nodes/edges/work budgets, deterministic continuation при provider support и partial причины.
- **Checks:** cycles/self-edge, diamond dedup, stale target, zero-match progress; bounded алгоритм не обещает bounded underlying unpaged targets() cost.

### graph view

- **Scope:** `apps/chrome/src/entities/relations/graph/*` и tests.
- **DoD:** ограниченный граф, выбор узла, expand в пределах negotiated limits, depth/fanout controls, связь с list/inspector; граф не обходит мир в UI.
- **Checks:** keyboard/list fallback, dense/cyclic/partial graph, node cap, stable focus; отсутствие бесконечного layout/скрытых запросов.

## T17 — Advanced Queries: AST и исполнение

### logical AST compiler

- **Scope:** `runtime/queries/logical.ts`, validator extensions/tests.
- **DoD:** all/none/any/and/or/not по registered definitions, fail-closed unresolved IDs, explicit empty operator semantics; никакого JS predicate input.
- **Checks:** equivalence с core на fixture, AST depth/node caps, duplicate/unknown tokens и пустые группы.

### relation/neighbor AST

- **Scope:** `runtime/queries/relations.ts`, tests.
- **DoD:** related-to/from, reachable-to/from, with-target/source с вложенными filters; target lifetime, maxDepth/includeStart и direction валидируются.
- **Checks:** direction equivalence, cyclic graph, stale/other-world target, unsupported provider; unbounded core graph/query work не маскируется page limit.

### query execution, count и cursor contract

- **Scope:** `runtime/queries/execute.ts`, tests.
- **DoD:** source-specific execution/cost, stable query fingerprint, on-demand exact/partial count, invalidation; paged provider progress и manual query-source capture различаются.
- **Checks:** expensive empty result, mutation/late answer, limit/hasMore/unknown total, draft change; не создавать скрыто полный toArray ради page.

## T18 — Advanced Queries: builder и результаты

### advanced query builder

- **Scope:** `apps/chrome/src/queries/builder/*` и tests.
- **DoD:** дерево операторов, searchable type/target pickers, inline validation, explicit Run/Count/Auto run off, draft/result separation; human-readable direction labels.
- **Checks:** keyboard nested editing, invalid/unresolved/deep expression, empty universal query warning, no code editor/eval.

### query results и navigation

- **Scope:** `apps/chrome/src/queries/results/*` и tests.
- **DoD:** reuse common entity table/inspector, query-changed marker, count progress/source provenance, cursor errors и pin/outside-filter semantics.
- **Checks:** slow result после нового draft, mutation invalidation, no matches vs not-run; results сортируются только в объявленной области.

## T19 — Локальные настройки, saved views и remap

### versioned local storage и presets codec

- **Scope:** `apps/chrome/src/settings/storage/*`, tests; manifest storage permission/exports — интегратору.
- **DoD:** schema/version validation, migration/reset, origin/project-key scope для layout, bounded settings/presets storage; game payload/history не persists по умолчанию. Corrupt storage возвращает defaults с понятным сообщением.
- **Checks:** quota/unavailable/corrupt, migration, stale runtime IDs, reset выбранного scope; импорт preset не merge-ит unsafe keys в prototypes/config.

### saved queries/views и remap

- **Scope:** `apps/chrome/src/queries/presets/*`, pure preset codec/tests.
- **DoD:** сохраняются AST/layout/project-defined keys, не payload; remap после новой session, unresolved types/targets не подменяются runtimeId/name guesses. Import/export presets проходит валидацию.
- **Checks:** duplicate labels, schema migration, missing project key, malicious/deep imported AST; unresolved preset не расширяет запрос молча.

## T20 — Resources inspector

### Resources reader

- **Scope:** `runtime/resources/*` и tests.
- **DoD:** registered resource catalog, presence/read/projector revision, selected sections, state-alias link; opaque services не обходятся автоматически, ownership/dispose не меняются.
- **Checks:** missing vs stored undefined различаются только при поддерживаемом public presence API; throwing projector, alias, replacement и byte caps.

### Resources list

- **Scope:** `apps/chrome/src/resources/list/*` и tests.
- **DoD:** search/name/kind/coverage, selected resource, captured/projector availability; list не снимает все payloads.
- **Checks:** duplicate/unnamed definitions, declared-but-absent, удаление выбранного ресурса и stale revision.

### Resources inspector

- **Scope:** `apps/chrome/src/resources/inspector/*` и tests.
- **DoD:** metadata/value/projected sections, limits/error/retry/copy, переход alias→State Explorer.
- **Checks:** getters/host objects/functions/cycles, partial tree, section failure не ломает мир; никакого автоматического codec.write.

## T21 — State Explorer

### State metadata и read adapter

- **Scope:** `runtime/state/read.ts`, `runtime/state/metadata.ts`, tests.
- **DoD:** current state.tryGet/read, stable/debug IDs, declared sections, unsigned mask/version/hasChanges, resource/event alias; actions/runtime context не сериализуются.
- **Checks:** default all mask, sign bit/unknown bits, clean с новой version, mutable без marking, absent/replaced handle и projected values.

### State Explorer

- **Scope:** `apps/chrome/src/state/explorer/*` и tests.
- **DoD:** searchable All/Dirty/Pinned list, metadata/status/sections/data/projected collections, Refresh/expand policy, переход в Change Log с filter.
- **Checks:** clean/version change одновременно, no readable data vs missing projector, captured limits, reset/replacement; не вызывать actions/clearDirty.

## T22 — Observed state differences

### observed differences

- **Scope:** `runtime/state/observed.ts` и bounded UI highlight adapter/tests.
- **DoD:** сравнение двух captured DTO в одной session/state/section scope, Observed provenance и gaps; only comparable paths, без полного deep compare uncaptured collections.
- **Checks:** direct mutable при прежней version, missed intermediate writes, truncated/not-captured branches → not comparable; observed time не runtime frame.

## T23 — Диагностические streams: ring, lease и чтение

### bounded diagnostic ring

- **Scope:** `runtime/streams/ring.ts` и tests; общий ring для state/events без UI.
- **DoD:** detached records с монотонным sequence/streamId, record/byte caps, oversized-record policy, oldest/newest и overwritten counters; ring никогда не держит live payload.
- **Checks:** wrap/resize/oversized/cycles, snapshot immutability, bounded memory; record count, page count и bytes имеют разные единицы.

### capture ownership, lease и cleanup

- **Scope:** `runtime/streams/capture-session.ts` и tests.
- **DoD:** explicit start/renew/stop/expiry, per-client ownership, effective settings/status; hidden panel не renew, duplicate writer не перехватывает capture; detach/world disposal освобождают records/sinks.
- **Checks:** expired/stale session, competing clients, stop/restart, disposal/reload; диагностическое управление не меняет игровой world.

### чтение stream и scheduler integration

- **Scope:** `runtime/streams/read.ts` и transport scheduler adapter/tests; root dispatcher меняет интегратор.
- **DoD:** afterSequence cursor, bounded filter scan/progress, explicit gap/sampling/overwritten, current capture status; читает только видимый stream, Pause view не Stop recording.
- **Checks:** cursor старше oldest, 0 matched rows с progress, slow poll, clear-view watermark и separate streams; нет двойных eval.

## T24 — App-side State/Events capture и channel metadata

### explicit state dispatch-boundary capture

- **Scope:** `runtime/state-history/app-boundary.ts`, integration fixture/tests.
- **DoD:** app-owned capturePending + outcome вокруг **фактического** dispatch, registered states only, masks/version/optional frame/source, detached preview; attempt/commit/rollback различимы. Не выдавать last-system snapshot за завершившийся dispatch.
- **Checks:** core world.update/late dispatch очищают mask внутри — wrapper после update обязан показать ограничение. Manual dispatch/error/reentrancy и no dirty state сохраняют исходную семантику.

### event metadata и channel stats adapter

- **Scope:** `runtime/events/channels.ts` и tests.
- **DoD:** explicit event definitions, buffered/receiver stats с глобальной/per-channel областью; declared/no runtime stats отличимы от нуля. Missing per-channel API — explicit provider либо узкое расширение T26, не копия global total в каждой строке.
- **Checks:** unused channels, duplicate names, receiver lifecycle и drained buffer; buffered != history length.

### app-owned event emission capture

- **Scope:** `runtime/events/app-emitter.ts`, integration fixture/tests.
- **DoD:** opt-in app wrapper вокруг реального send с before/outcome metadata/projector, без receiver/monkeypatch; scope `App wrapper sends` явный, gameplay не зависит от наличия capture.
- **Checks:** direct/state/core sends не появляются вымышленно, failure/no receivers, payload mutation после send, duplicate native+app sources не удваивают записи без provenance.

## T25 — System registration и invocation wrappers

### system metadata registration

- **Scope:** `runtime/systems/registration.ts` и tests.
- **DoD:** explicit registrationId/label/group/phase/order/sequence, lifecycle/event/rate-limit metadata; один callback в двух registrations различим; unknown actual order помечен unknown.
- **Checks:** functions/objects/definitions/factories/once/event receiver, одинаковые labels и отсутствие metadata; не обращаться к private SystemRegistry.entries.

### opt-in actual invocation wrappers

- **Scope:** `runtime/systems/instrument.ts`, callable/object wrappers/tests.
- **DoD:** сохраняются this/args/return/throw/init/destroy обычных system function/object; hooks off не добавляет измерение. Definition/factory и scheduling-specific cases вынесены в T25.
- **Checks:** exception/finally, bound methods/lifecycle errors, повторная registration; diagnostic callback failure не меняет gameplay.

### SystemDefinition/factory instrumentation

- **Scope:** `runtime/systems/definitions.ts`, tests.
- **DoD:** wrapper до createSystem сохраняет createContext, init/update/destroy и per-registration isolation; opaque уже созданный factory требует explicit provider/definition, без private-symbol reflection.
- **Checks:** два worlds/две registrations одного definition, context creation failure, disposal и незавершённый init; metadata vs actual factory coverage видны.

### rate-limited/once/event helper integration

- **Scope:** `runtime/systems/scheduling.ts`, fixtures/tests.
- **DoD:** actual inner update измеряется до помещения в rate-limiter; once lifecycle, event handler per-message и receiver-drain wrapper имеют отдельные invocation kind. Existing order/sequence фиксируется explicit metadata.
- **Checks:** skipped wrapper checks не inner calls, handler exceptions/reentrancy, fixed/late/render/once и negative dt; no-double-wrap/no-double-count.

## T26 — Подтверждённые API gaps: минимальные контракты

### доказанные public API gaps и решение по узким hooks

- **Scope:** ADR/evidence tests только для невозможных внешних сценариев: automatic dispatch stream, core/internal event sends, scalable entity/link paging. Не создавать общий debug framework внутри core.
- **DoD:** для каждого gap зафиксированы exact callsite, существующие public alternatives, требуемая семантика, disabled/production cost и выбранный минимальный контракт. Для полного релиза точный automatic dispatch и internal sends закрываются provider-ом либо T27/T28, а не переименованием polling в history.
- **Checks:** воспроизводимые failing acceptance fixtures до исправления. В частности `src/world.ts:935–956` automatic update/late dispatch; `src/state.ts:474–485,748–789` capture/clear/send/rollback; `src/events.ts:284–286` internal send entry. API может быть обычным typed observer/provider/injection, без зависимости core→devtools.

## T27 — Точный State dispatch source

### точное наблюдение automatic State dispatch

- **Scope:** только выбранный public seam в core `src/state.ts` и один test module; adapter binding в отдельном `runtime/state-history/native-source.ts`. Изменения core и binding сдавать последовательно.
- **DoD:** native auto update/late/manual dispatch зарегистрированных states даёт exact batch mask/identity и outcome; capture point после подготовки batch, до отправки, result commit/rollback. Observer exceptions не меняют исходный throw/rollback/reentrancy. Не требуется новое API, если тот же контракт доказан существующим provider-ом.
- **Checks:** send failure/partial failure, dirty added during dispatch, restore/clear semantics, no runtime payload retention. Disabled/no-sink путь не создаёт records/closures; baseline/bundle delta измерены и T36 пройден. Полная field assignment history не обещается.

## T28 — Event send source, включая внутренние sends

### наблюдение отправок Events, включая внутренние

- **Scope:** только выбранный public seam core `src/events.ts` и tests; adapter `runtime/events/native-source.ts` отдельно.
- **DoD:** сообщения от direct World/EventBus/state sends видны без дополнительного receiver; attempted/completed/failed и not-buffered/no-receivers различимы лишь там, где core это знает. Observer не меняет clone/error/send order и не владеет payload.
- **Checks:** no receivers, cloning failure, observer failure/reentrant sends, state-generated event, reset/dispose; no-sink overhead и production binding проверены T36. Не объявлять completed send подтверждением обработки всеми receivers.

## T29 — Bounded entity/relation providers при необходимости

### bounded entity read API при необходимости

- **Scope:** отдельный минимальный generic entity paging/provider seam в core только если measured query cost блокирует agreed workloads; один модуль + tests.
- **DoD:** cursor/version/maxVisited/maxRows для entity scanner. Existing query semantics/storage не меняются, root не зависит от DevTools. Relation paging — отдельная T29.
- **Checks:** sparse/high-water/0-match/mutating worlds, visited slots действительно bounded. Если внешний provider достаточен, карточка закрывается evidence такого provider, а не молча пропускается.

### bounded relation read API при необходимости

- **Scope:** generic link paging/provider seam только если public targets/sources copies блокируют budgets; отдельный core владелец, без параллельной правки World с T29.
- **DoD:** outgoing/incoming cursor/version/maxVisited/maxRows, без выдачи live storage, с теми же relation semantics. Внешний provider принимается вместо core change только при доказанном эквивалентном контракте.
- **Checks:** huge fanout, removal между страницами, cycles/stale targets, empty scan progress; output cap не маскирует полный скрытый обход.

## T30 — Дополнительная dirty-mark capability

### optional точные dirty-mark записи

- **Scope:** explicit opt-in mark observer либо app-supplied write wrappers для всех заявленных операций; `runtime/state-history/mark-source.ts`, core только при подтверждённом gap.
- **DoD:** Dirty mark provenance отделён от Dispatch; операции patch/set/markChanged покрыты согласно declared scope. Mutable без mark и фактические field diffs не реконструируются.
- **Checks:** no-op set, повторный mark, clear/rollback, callback error isolation, disabled overhead. Это дополнительная capability, не условие достоверности обязательного dispatch log; отсутствие явно показано пользователю.

## T31 — State Change Log

### State Change Log UI

- **Scope:** `apps/chrome/src/state/change-log/*` и tests.
- **DoD:** list/details, state/section/kind filters, sequence/time/frame/source provenance, dirty decoded masks, capture outcomes, gaps; связь Explorer↔Log; реальные runtime-backed entries.
- **Checks:** Observed/Dispatch/Mark не смешиваются без badges, oldValue/frame/source отсутствуют честно; Pause view/Stop recording/Clear view различны, reload session boundary видима.

### шумные streams, aggregation и копирование

- **Scope:** `apps/chrome/src/state/change-log/aggregation/*` и tests.
- **DoD:** optional grouping одинаковых state/section entries по окну с реальным count, jump-to-latest, поиск loaded previews, Copy selected с limits/provenance; source records не теряются молча.
- **Checks:** burst частый input-state, selection при overwrite, group expansion только сохранённых записей; aggregation count не выдаётся за количество всех фактических изменений мира.

## T32 — Events Channels и History

### Channels UI

- **Scope:** `apps/chrome/src/events/channels/*` и tests.
- **DoD:** searchable channel list, descriptor metadata/stats/provenance, capture capability/status и переход к History с channel filter.
- **Checks:** declared-but-unused, global-only metrics, missing stats, long/duplicate labels; реальное нулевое значение не подменяет unsupported.

### Event History UI

- **Scope:** `apps/chrome/src/events/history/*` и tests.
- **DoD:** sequence/time/channel/payload list, captured value details/explicit entity links, Start/Stop/Pause/Refresh/Clear view, counters/gaps и source scope; internal capture fixture обязателен для полного релиза.
- **Checks:** no pre-capture history, non-entity payload, stale entity link, failed sends и overwritten selection; UI не отправляет gameplay events при переключении tabs.

## T33 — Systems profiling и UI

### bounded timing samples и reader

- **Scope:** `runtime/systems/samples.ts`, `runtime/systems/read.ts`, tests.
- **DoD:** last/mean/max/calls/window и optional percentiles с единицами, invocation kind/scope, bounded samples/world budget, inclusive/inner coverage; off по умолчанию.
- **Checks:** samples cap/eviction, zero calls vs 0 ms, exception samples, timer precision. Async/GPU/frame time не выводятся из sync callback timing, двойная сумма wrapper/inner исключена.

### Systems metadata UI

- **Scope:** `apps/chrome/src/systems/list/*` и tests.
- **DoD:** execution-order list, filters phase/group/name, lifecycle/event/frequency metadata, selected details и Not instrumented; без игровых enable/disable checkboxes.
- **Checks:** equal order + registration sequence, duplicate functions, unsupported factory timing и missing group; metadata не выдаётся за measurement.

### Systems profiling UI

- **Scope:** `apps/chrome/src/systems/profiling/*` и tests.
- **DoD:** opt-in profiling controls, sort Last/Mean/Max, bounded recent samples, sample window/calls/errors/source coverage; % только при корректном знаменателе.
- **Checks:** rate-limiter inner vs wrapper, cold/unobserved/overwritten samples, no poll-as-timing; real instrumented fixture и UI disabled state при отсутствии capability.

## T34 — Frame/world targets и reconnect

### поддерживаемые known-frame targets

- **Scope:** `apps/chrome/src/transport/frame-targets/*`, fixture/tests.
- **DoD:** Main и explicit known frameURL targets, handshake/session scope проверяется для выбранного target; не выдавать resources/network list за frame tree. При неподтверждённой уникальности URL/identity показывать ambiguous/unknown, не читать другой frame молча.
- **Checks:** same-origin/cross-origin permitted eval, navigation/reload, одинаковые URL/redirect, отсутствующий bridge; workers и isolated contexts остаются явно unsupported этим transport.

### frame/world selector и reconnect

- **Scope:** `apps/chrome/src/shell/frame-selection/*`, tests; composition root у интегратора.
- **DoD:** scope-first selection, world list отдельно для каждого frame, pending reply invalidation, main fallback по явному действию; persisted layout не переносит handles между frames.
- **Checks:** одинаковые labels/IDs в разных frames, stale nonce/session, slow old response; при ambiguity нет активных inspect действий.

## T35 — Themes и Settings UI

### theme, density и общие UI tokens

- **Scope:** `apps/chrome/src/theme/*` и shared tokens только; component owners не редактируют их параллельно.
- **DoD:** system/light/dark, density/font size/reduced motion, умеренные mint/yellow accents, status/text contrast; предпочтения сохраняются.
- **Checks:** переключение темы DevTools/system, zoom/long names, статус не кодируется только цветом; theme не меняет measured data/selection.

### полный Settings UI

- **Scope:** `apps/chrome/src/settings/view/*`, tests.
- **DoD:** Refresh/page limits/format precision/foldouts/observed diff/capture leases, effective caps с источником, reset layout/settings по scope; persisted record flag не включает capture автоматически после reload.
- **Checks:** invalid/out-of-range values, host caps нельзя повысить UI, Reset не вызывает world.reset/load/clearDirty; missing capability отражена.

## T36 — Полная dev/prod совместимость

### esbuild dev/prod integration recipe

- **Scope:** `fixtures/esbuild-app/*`, output checker adapter/tests.
- **DoD:** compile-time define, guarded dynamic import, dev attach и prod exclusion подтверждены metafile по всем outputs; docs recipe соответствует fixture.
- **Checks:** split chunks/maps/external imports, production runtime No bridge, negative unconditional-import control; не заявлять поддержку непроверенной конфигурации.

### webpack dev/prod integration recipe

- **Scope:** `fixtures/webpack-app/*`, stats checker adapter/tests.
- **DoD:** documented mode/define/replacement, ESM production tree shaking, dev attach и prod output exclusion; no unsafe sideEffects declaration ради прохода проверки.
- **Checks:** all chunks/assets/maps/module stats, unresolved external debug import и отрицательный контроль; версия toolchain зафиксирована.

### production matrix с полным набором capture hooks

- **Scope:** production checker fixtures для включённых при dev state/event/system adapters и выбранных core seams; configs у интегратора.
- **DoD:** Vite/esbuild/webpack production без DevTools modules/bridge/sinks/timers/rings/wrappers, client dev работает, SSR safe, HMR import race закрыт. Общий optional native observer API core учитывается отдельно с measured delta, без обещания нулевых bytes/branches.
- **Checks:** same fixture с capture off/on в dev, normal/custom modes, lease expiry/dispose; metadata/helper import вне guard — отрицательный контроль. Instrumented fixture не проходит только за счёт выключенного UI.

## T37 — Полная приёмка, performance, memory и accessibility

### полный performance report

- **Scope:** deterministic benchmark fixture + report; измерение одной subsystem/workload за запуск, не весь bench framework.
- **DoD:** зафиксированы hardware/browser/core/devtools versions, seed, dense/sparse worlds и несколько размеров, basic vs full capture vs timing. Отдельно snapshot build/round-trip/bytes/allocations и app frame mean/p95 при реальном frame hook.
- **Checks:** baseline core-only, adapter imported-disabled, attached hidden, visible sections, query-source vs bounded provider; выявленные превышения caps/бюджетов исправлены или отражены supported workload, не скрыты усреднением. Poll duration не выдается за FPS/frame time.

### retention/cleanup и memory report

- **Scope:** lifecycle/memory fixture и retainer report; fixes в owning modules отдельными small tasks.
- **DoD:** record/byte caps соблюдаются, after detach/unregister/dispose/lease expiry не остаются adapter-owned ссылки на worlds/payloads/contexts; graphs/history/pins ограничены. Обычный core query cache отличим от debug retention.
- **Checks:** повторные attach/detach/HMR, paused view при running capture, throwing projectors, huge payload bursts; heap tooling/retainer evidence, а не flaky ожидание мгновенного GC.

### protocol и extension trust-boundary audit

- **Scope:** adversarial protocol/rendering fixtures, validation report и локальные fixes по владельцам.
- **DoD:** недоверенный page payload не становится code/HTML/extension command; версии/scope/limits обязательны, source URLs валидируются, local storage импорт проходит schema; никаких default external telemetry calls.
- **Checks:** malformed/oversized/deep values/AST, getters/toJSON/proxy throws, prototype keys, malicious labels, stale frame/session, result error spoofing; eval string строится только константным expression + валидированным JSON.

### browser acceptance Entities/Queries/Stats

- **Scope:** реальные Chrome acceptance fixtures/runner для entities/query/graph/stats, screenshots и report.
- **DoD:** A03–A09/A24 из ТЗ закрыты по зарегистрированному scope, numeric buffer attached, count/source caps корректны; оба режима entity source проверены.
- **Checks:** independent fixture с create/delete/reuse/load/reset, graph cycles, high-water slots, unknown type/remap, slow queries; mock Chrome tests не заменяют этот запуск.

### browser acceptance Resources/State

- **Scope:** реальные fixtures/resources/state Explorer+Log сценарии, report.
- **DoD:** A10–A15 покрыты, Explorer↔Log navigation работает; exact auto update/late/manual dispatch и error outcome проверены; observed diff имеет отдельную provenance.
- **Checks:** getter/codec не вызваны автоматически, clean+version changed, mutable bypass, missing frame/source/old values, stream overflow/restore/reload и section filtering.

### browser acceptance Events/Systems

- **Scope:** реальная capture/profiling fixture и report.
- **DoD:** A16–A19 покрыты, core/state/direct sends capture проверен, event queue не удерживается, actual system callbacks и rate-limited inner timings достоверны.
- **Checks:** clone/handler errors, no receivers, factory contexts, repeated registration, hidden/closed panel, lease/client collision, Pause/Stop/Clear semantics и drops.

### browser targets/lifecycle и City walkthrough

- **Scope:** Chrome version/targets/navigation/lifecycle fixture и полный recorded walkthrough.
- **DoD:** A20–A25 закрыты, Main/known unambiguous frames работают, ambiguous/workers честно unsupported; сценарий City связывает entity→relation→Multi→State→event history. При отсутствии City checkout используется equivalent fixture с тем же ECS workflow и явно указано, что реальный City smoke ещё нужен.
- **Checks:** DevTools до/после navigation, reload, slow/stale responses, narrow/keyboard UI. Поддерживаемая minimum Chrome version фиксируется по реальному test, Edge не заявляется без проверки.

### accessibility и responsive pass

- **Scope:** audit report + конкретные accessibility/layout fixes по одной view за выдачу; shared changes только через владельца.
- **DoD:** keyboard table/tree/graph fallback, focus retention/restore, accessible names/live status, light/dark contrast, 400/700/1200 px и короткая высота. Для большого audit fixes выдаются отдельными маленькими карточками, не массовый рефакторинг.
- **Checks:** real browser keyboard/reduced motion/zoom, long labels, virtual row indices без fictitious totals; tooltip не единственный способ выполнить действие.

## T38 — Packaging, документация и выпуск

### final packaging/compatibility

- **Scope:** runtime npm tarball, pure protocol declarations, extension zip, compatible core versions и license/asset manifests.
- **DoD:** clean consumer без workspace/source aliases, проверенные peer ranges, core не bundled в runtime/extension, `/protocol` import не тянет runtime; version compatibility и migration notes зафиксированы.
- **Checks:** packed-consumer NodeNext + browser matrix всех поддерживаемых toolchains, zip load unpacked, maps/assets и manifest permissions; release-проверки работают в CI.

### воспроизводимый integration quick start

- **Scope:** root README + integration quick start нового repo, без всего справочника UI/протокола.
- **DoD:** dev/prod/SSR/HMR recipes, explicit attach/definitions/source/projectors/cleanup, packed installation; snippets используют actual exports. Reference/capture/UI docs — T38.
- **Checks:** человек с чистым consumer проходит setup/Chrome workflow по docs без скрытых local paths; link/snippet validation. Документы и screenshots не остаются только в ignored `.profiles`.

### full release candidate и вторая пользовательская приёмка

- **Scope:** feature/acceptance matrix, versioned artifacts, changelog, release checklist и пользовательская проверка полного набора.
- **DoD:** каждая обязательная строка таблицы §3.3 имеет runtime-backed fixture, browser evidence, limits/errors и docs; нет неразбитого feature backlog или вкладок-заглушек. Optional capabilities отключены только по документированной причине, не вместо реализации required features.
- **Checks:** полный A01–A25 applicability report, production artifact No bridge, user feedback по полному UI зафиксирован; open blockers не маскируются словом MVP. Готовность к публикации не означает, что artifacts уже опубликованы.

### source repository/tag/release assets

- **Scope:** отдельный remote repo при его отсутствии, reviewed commit/tag, source license и versioned release assets; без npm/store/deploy в этой карточке.
- **DoD:** опубликованы именно проверенные версии/артефакты, hashes/changelog/peer compatibility известны, ссылки и rollback instructions в release docs. Публикация не side effect build/test/analysis.
- **Checks:** clean checkout с tag воспроизводит checks/артефакты. До фактического выполнения статус `todo`, без заявления «выложено».

### npm runtime release

- **Scope:** `@forge-ecs/devtools` tarball/version/provenance/dist-tag и public release notes; core release только если K-карточки действительно меняли core и нужна новая совместимая версия.
- **DoD:** registry содержит проверенный tarball и корректные peer/exports; protocol и runtime версии согласованы, dev-only integration остаётся recipe по умолчанию.
- **Checks:** чистый installed consumer из registry, Vite development и production No bridge; не публиковать `workspace:` dependencies или случайный local path.

### Chrome extension release

- **Scope:** проверенный extension zip, store listing/screenshots/privacy/permissions, submission и запись его реального статуса.
- **DoD:** загружен именно tested artifact с совместимым protocol; submitted/pending/published различаются. Нет лишних permissions или игровых payload в telemetry.
- **Checks:** установка финального package и подключение к installed npm fixture, prod No bridge; не объявлять публикацию завершённой до подтверждения store.

### публикация документации

- **Scope:** docs site/build/deploy с проверенными release URLs; добавление ссылки в основной ForgeECS docs — отдельная маленькая правка, без копирования adapter в core.
- **DoD:** доступны quick start/reference/versions/install links, ограничения/provenance соответствуют release; sourcedocs и deployed версия связаны.
- **Checks:** реальные links/install snippets и отсутствие clipboard/local paths в публичных docs; build/deploy не публикует diagnostic payload.

### protocol/capability reference

- **Scope:** `docs/protocol.md`, `docs/capabilities.md` и schema references.
- **DoD:** wire versions, IDs/scope, operations/errors/limits, source coverage и compatibility, core observer seams if any; stable keys и remap policy описаны.
- **Checks:** reference сверяется с actual exported schema/fixtures; ни одна required операция не существует только в тексте.

### руководство по всем экранам

- **Scope:** UI workflow docs/screenshots только, без protocol source edits.
- **DoD:** Worlds/Entities/Queries/Resources/State/Events/Systems/Settings, relations/presets, keyboard/frames, пустые/error/stale состояния; отличия Pause UI/Stop capture/Clear view и readonly controls объяснены.
- **Checks:** screenshots актуальны, links к integration/providers корректны, user workflow повторяется без скрытых настроек.

### capture/performance/troubleshooting guide

- **Scope:** diagnostic integration + troubleshooting docs и measured reports.
- **DoD:** exact vs observed/mark/dispatch/event outcomes, frame/source availability, leases/gaps/drops, no receiver retention, overhead workload/cleanup, No bridge/ambiguous/unsupported troubleshooting.
- **Checks:** все показатели и обещания подкреплены reports; инструкции не предлагают runtime production activation через localStorage/query string.
