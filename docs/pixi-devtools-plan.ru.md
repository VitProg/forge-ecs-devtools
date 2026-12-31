# Pixi DevTools: анализ, архитектура и план реализации

Это внутренний план разработки. Пользовательские руководства оформляются отдельно как описание готового API.

## Цель и полный объём

Отдельный npm-пакет **`@forge-ecs/devtools-pixi`**, каталог `packages/devtools-pixi` в репозитории DevTools. Один пакет обслуживает PixiJS 8 и `@pixi/3d`; 3D-зависимости не попадают в приложение, использующее только 2D. Chrome-панель остаётся общей: рендерер исполняется в инспектируемой странице, расширение получает ограниченные DTO.

В объём входят все согласованные возможности:

- выбор на canvas, hover и переход сцена → ECS;
- выбор в Entities, подсветка и переход ECS → представления;
- View inspector, дерево сцены и поиск объектов без ECS-владельца;
- логические, локальные, мировые и отображаемые трансформации;
- 3D-интерполяция, XY → XZ, высота, Euler/quaternion;
- рамки, 3D bounds/оси и необязательное кадрирование камерой;
- проверяемые причины отсутствия изображения;
- сводки текстур, материалов, геометрии и владения ресурсами;
- batch/slot inspector, выбор конкретного instance, подсветка и focus;
- несколько миров/canvas/viewports, очистка и защита от устаревших ссылок;
- проверка отключённого режима, production, документация EN/RU/ES и упаковка npm.

Это не план MVP. Промежуточные этапы нужны для проверки зависимостей, а не для исключения batch picking или других согласованных функций.

## Что подтверждено кодом

Анализ интеграций выполнен по checkout `forge-ecs-ecs-pixi`, commit `2597a52932906b98eb8ab99d80700f960342a0d7`, прежде всего `packages/pixi/src/index.ts`, `packages/pixi-3d/src/index.ts`, их README и browser examples. DevTools — main `4a8286ab982ffc9c6825cef8ce069065e2f2c7f1` с world-only connection. При старте реализации проверить расхождения с актуальными ветками интеграций.

| Имеющаяся основа | Что используем | Что требуется добавить |
| --- | --- | --- |
| `PixiView.root`, `Pixi3DView.root` | Прямая связь сущности и корня представления | Безопасный inspector/provider, обратное разрешение дочернего объекта |
| `PixiSelectionRequest`, `Pixi3DSelectionRequest` с `EntityGID` | Корректная модель идентичности | Независимый debug picker, не подмена игрового selection |
| `createPixiFeature({parent,...})`, `createPixi3DFeature({parent,...})` | Регистрация компонентов и систем, lifecycle | Контекст canvas/renderer/View3D; одного parent недостаточно |
| `readTransform`, `readPose`, previous pose, alpha, mapping | Объяснение связи логики и изображения | Read-only представление фактически использованных bindings/mapping |
| `Pixi3DBatchSlotLease`: batch/index/generation/isCurrent | Проверка актуальности владения | Публичный контракт snapshot/resolve slot и точный hit-test |
| DevTools world catalog, projector, entity handles | Обнаружение данных и инспекция | Renderer capabilities, протокол действий и debug-session lease |

Движок `@pixi/3d` 0.2.1 предоставляет `View3D.worldToScreen`, `screenToRay`, `screenToWorld`, `View3DEvents.raycast/raycastAll`, геометрические bounds и BVH. Hit result не содержит instance index. Batch slots не являются дочерними узлами сцены. Публичных setter-методов batch недостаточно для произвольного восстановления geometry/matrix/owner слота.

`raycastAll` не является универсальным точным выбором billboard/skinning/morph/batch. Некоторые экспортированные intersection helpers помечены `@internal`: экспорт не делает их допустимым контрактом. Для поддерживаемой статической геометрии использовать публичный BVH или собственный проверенный triangle picker. Для деформируемой геометрии нужен явный hit proxy/custom provider с объявленным уровнем точности.

## Границы пакетов и подключения

Предлагаемые entry points: `@forge-ecs/devtools-pixi` — фасад, `./pixi` — только 2D, `./pixi-3d` — 3D, `./protocol` — чистые типы/валидаторы renderer DTO. Окончательный export map фиксируется в PX01.

Основной сценарий сохраняет один вызов с миром:

```ts
const connection = attachDevtools(world);
```

В rendering-приложении функция импортируется из нового пакета-фасада. Внутри он использует базовый DevTools adapter и добавляет renderer capabilities. Базовый пакет не должен зависеть от Pixi или автоматически скачивать неизвестные плагины. Импорт фасада не устанавливает listeners, observers или глобальный bridge; подключение остаётся внутри development guard.

Интеграции предоставляют обычный публичный контекст rendering feature: parent, canvas/renderer и для 3D конкретный View3D/camera, bindings и принадлежность миру. Фасад обнаруживает его по типизированной capability через каталог мира. Нужен контракт с идентичностью, не поиск по отображаемому имени и не использование `stableId` как debug-маркера: `stableId` влияет на сохранения.

Рекомендуемая граница: generic optional integration-capability metadata, не содержащая типов Pixi/Chrome; контекст хранится в world-owned ресурсе. Проверить, достаточно ли существующего public catalog и metadata. Любое расширение core — только по доказанному gap и отдельным PR, без зависимости core от DevTools. Типовой импорт shared contract должен исчезать при сборке, а normal rendering entries не должны импортировать debug runtime.

Если приложение использует нестандартный renderer, custom transform reader или внешние записи в batch, предусмотреть явный provider override. Это расширенный сценарий; он не превращается в обязательный список сущностей/типов для стандартных features.

## Provider и протокол

Публичный provider исполняется в странице. Контракт разделяет дешёвое описание capabilities и активную сессию. Минимальные группы методов: describe, inspect entity views, page scene children, resolve object owner, hitTest, highlight, focus, release. `beginSession` возвращает disposable с ограниченным сроком действия. Точные TS-сигнатуры, лимиты и операции фиксируются в PX01–PX04, до параллельной реализации UI/runtime.

В wire нет Container, Mesh, texture, renderer, функций, symbol, typed geometry buffers или WebGL/WebGPU handles. Только проверяемые IDs, числа, строки, ограниченные массивы и ссылки. Локальный symbol поколения lease остаётся в provider; наружу выдаётся opaque serializable token. При каждом действии проверяются session, world, epoch, entity generation, provider/view generation и актуальность slot lease.

Список операций должен покрывать discovery/providers, entity views, scene paging/search, pick session start/poll/stop, hovered/selected result, highlight/clear и focus. Общие `inspectEntity`/Queries сохраняются. Команды визуальной диагностики доступны только активному владельцу lease и выбранному frame/world. Focus — отдельное явное действие, потому что меняет камеру; автофокус при обычном выборе выключен.

Различать постоянное явное кадрирование и временный preview камеры. Временное состояние восстанавливать только если оно всё ещё принадлежит debug-сессии: не затирать последующее управление камерой приложением или пользователем. Для управляемой приложением камеры provider согласует focus с её контроллером, а не перезаписывает transform в обход него.

Текущий inspectedWindow transport — request/response. Результат page picking хранится как последний revision, читается панелью; постоянного event pipe и накопления очереди движений указателя нет. Hover coalesced, устаревшие ответы отбрасываются. Навигация, смена frame/world, panel hide/dispose и истечение lease выключают инструменты.

## Пользовательские сценарии

### Сцена ↔ сущность

Кнопка выбора в DevTools включает временный inspector mode. Hover показывает подсветку и краткую метку, клик выбирает сущность и завершает режим; Escape отменяет. Игровые selection-компоненты и selection events не изменяются. В inspect mode ввод перехватывается только у выбранного canvas; в обычном режиме listeners отсутствуют. Отдельно проверить pointer capture, drag, context menu, touch и отмену режима при потере фокуса.

Дочерний объект разрешается в ближайший корень с ECS-владельцем. Чисто декоративный узел доступен в дереве как объект без владельца; ID не угадывается. Одна сущность может иметь несколько представлений: выбирать конкретный provider/view, а не один глобальный root.

В Entities добавить блок **View** и действия «Показать на сцене», «Открыть в дереве», «Кадрировать». Дерево содержит provider/canvas roots, ECS-owned roots и обычные дочерние объекты. Дети загружаются страницами, раскрытые ветви не теряют выбор при обновлении. Для global search требуется собственная ограниченная операция — поиск по загруженной странице не выдаётся за поиск по всей сцене.

### Inspector и диагностика

Показывать тип, имя, владельца, live/stale state, local/world transform, effective visibility с цепочкой родителей, bounds и ссылки на ресурсы. Для 3D отдельно показывать logical current/previous pose, alpha/mapping и фактически отображаемую позу. Нельзя сравнивать rendered transform одного кадра с логическими данными другого без timestamps/revisions и выдавать это за точное расхождение.

Диагностика различает факты: нет visual/view/position, root ещё не создан или уничтожен, parent отсутствует/скрыт, effective alpha нулевая, transform некорректен, view/slot устарел. Причины clipping/culling/occlusion выводятся только при наличии соответствующего renderer evidence. «Вне camera bounds» не означает «не видно из-за глубины». Неподтверждённая причина остаётся unknown.

Сводки ресурсов: идентичность, имя, размеры/counts и связь с представлениями, ownership. Общая texture/material/geometry не освобождается DevTools. Не читать GPU buffers и не вычислять точный объём GPU памяти по числу объектов. CPU-время синхронизации, число объектов, submissions и GPU draw calls — разные метрики; GPU profiling не входит в этот scope.

## Точный выбор batch-instance

1. Получить актуальный набор slot snapshots: geometry, batch-local rendered matrix, batch world transform, visibility, owner GID, pool epoch и поколение lease. Обеспечить публичное чтение или контролируемую точку записи в интеграции, не использовать private поля движка.
2. Построить луч выбранного View3D из координат canvas с учётом CSS size, resolution, viewport и трансформации View3D. Проверить вложенные контейнеры, несколько камер и точки за камерой, где projection возвращает null.
3. Пройти broad phase по преобразованным bounds, затем triangle/BVH test для подходящих instances. BVH строится/прогревается только в активном режиме, с бюджетом и отменой; общий geometry cache не уничтожает geometry приложения.
4. При non-uniform scale/отрицательном scale переводить hit обратно в world coordinates и сравнивать мировые расстояния. Локальные `t` нельзя сравнивать между объектами напрямую.
5. Сопоставить результаты batch и обычных meshes с объявленными правилами depth/visibility/picking. Render order 2D не подменять ближайшим 3D расстоянием. Прозрачность/alpha-test/custom shaders требуют оговорённой политики или proxy: не обещать pixel-perfect выбор без данных материала.
6. Повторно разрешить owner и lease при применении результата. Slot index не является identity. Удалённый и повторно выданный slot не должен подсветить новую сущность по старому результату.

Подсветка instance использует отдельный debug proxy/outline либо явно поддерживаемый material channel. Сохранить исходное состояние и восстановить при отмене, expiry и slot reuse. Shared material/geometry не изменяются ради одного instance. Focus вычисляется по преобразованным границам выбранного slot, не по центру всего batch.

Риск начального snapshot на paused сцене обязателен к решению: данные не заменяются текущей simulation pose. При отсутствии публичного matrix/geometry getter исследовать read-only API интеграции, opt-in writer tracking с корректным initial snapshot или небольшой публичный engine API. Невозможность получить точные данные блокирует задачу batch picking, а не закрывает её приближением по центрам.

## Режимы работы и производительность

| Режим | Разрешённая работа |
| --- | --- |
| Пакет не импортирован / production | Обычная интеграция; debug modules, listeners, overlays, hooks, caches отсутствуют |
| Импорт без attach | Только определения функций/типов; без глобальной регистрации и побочных эффектов |
| Adapter attached, панель закрыта или инструмент off | Нет picking listeners, ticker callbacks, scene scans, BVH builds, GPU overlays или native subscriptions |
| Открыт inspector | Чтение только запрошенных объектов; bounded snapshots и paging |
| Активны picker/highlight | Ограниченный active work, coalescing, lazy owner index, только нужный overlay |
| Stop/dispose/expiry | Снять listeners/hooks, восстановить input/material/camera state, освободить только собственные ресурсы |

Не добавлять постоянное `if (devtools)` в render sync ради нового пакета. Использовать точки подключения, активируемые вне горячего цикла и полностью снимаемые. Измерить это на реальном 2D/3D sync, а не только на core update. Публичный context может добавить cold metadata, это учитывается отдельно от frame-time и не называется нулём дополнительных bytes.

## Задачи реализации

Каждая PX-задача — самостоятельный результат для одного исполнителя. Внутренние пункты не превращать в десятки отдельных назначений. Ориентир — 1–3 рабочих дня на задачу; PX03/PX16 допускают больший объём по результатам прототипа. Оценки уточняются после фиксации контрактов.

| ID | Результат и границы | Зависимости | Приёмка и проверки |
| --- | --- | --- | --- |
| PX01 | ADR: состав пакета, exports/optional peers, фасад и generic capability discovery; схема lifecycle/ownership | — | Одна world-only точка подключения, 2D-only consumer без 3D dependency; нет цикла core→DevTools |
| PX02 | Исполняемые spikes 2D/direct 3D: canvas context, owner lookup, camera/projection/hit-test | PX01 | Дочерние nodes, два canvas, scale/DPR, picking:false; зафиксированы public APIs и короткие fixtures |
| PX03 | Исполняемый spike точного batch hit: geometry+matrix snapshot, BVH, initial paused snapshot | PX01 | Два перекрывающихся instances и slot reuse различаются; выбран публичный способ чтения, лицензии/версия engine зафиксированы; нет nearest-centre подмены |
| PX04 | Shared TS/DTO contract, operations, version/capability negotiation, лимиты и lease ownership | PX01–PX03 | Валидаторы некорректных/oversized/stale requests, backward-compatible обычный ECS panel; согласован контракт для параллельной работы |
| PX05 | Workspace/npm scaffold `devtools-pixi`, facade, exports, optional peers, SSR/cold import | PX04 | Fresh packed consumers: 2D-only, 3D-only, оба, без renderer; лишняя ветка не загружается; команды сборки не публикуют |
| PX06 | Публичный rendering context/discovery seam в Pixi-интеграциях, typed bindings и lifetime | PX02,PX04 | Автоматическое обнаружение через world, explicit custom-provider override; destroy/reset/load/HMR снимают контекст; отдельный PR при доказанном core gap |
| PX07 | 2D provider: owners, view snapshots, local/world transform, visibility, bounds | PX05,PX06 | Вложенные transforms, hidden parent, отсутствующий root, числовые компоненты, один entity с несколькими views; только ограниченные DTO |
| PX08 | 3D provider: direct views, camera, logical/rendered pose и interpolation | PX05,PX06 | XY→XZ+height, shortest yaw/quaternion, alpha clamp, static dirty/dynamic; реальные rendered данные и revisions |
| PX09 | Owner index и scene tree/search: paging, стабильные IDs, не-ECS nodes, global bounded search | PX07,PX08 | Большое дерево, lazy children, cancellation, reload identity, нет полного scan на idle; частичный результат явно отличается от полного |
| PX10 | Pick controller и transport: start/hover/commit/poll/stop, input isolation, Escape, lease | PX04,PX07,PX08 | Игра получает прежний input при off; inspect mode не меняет Selected/gameplay events; stale ответы и другой владелец отклоняются |
| PX11 | 2D hit-test и overlay: sprites/containers, clipping policy, рамка и label | PX09,PX10 | CSS/DPR/parent transforms, nested owner, hidden/noninteractive objects, picking:false, pointer cancel; overlay не перехватывает игру |
| PX12 | Direct 3D hit-test/axes/bounds, camera focus и восстановление | PX08,PX10 | Нормальные depth rules, несколько viewports, behind-camera/null projection, nonuniform scale, Escape и отмена focus; камера меняется только явно |
| PX13 | Chrome UI View inspector + дерево и двусторонняя навигация | PX04,PX09,PX10 | Открытие entity по клику на сцене, выбор конкретного view, highlighting/pin/history, keyboard/tooltip, ошибки capabilities; polling сохраняет выбор |
| PX14 | Диагностика отображения и resource summaries | PX07,PX08,PX13 | Fixtures для каждой объявленной причины; Unknown при недостатке evidence; shared ресурсы не освобождаются и payload ограничен |
| PX15 | Batch snapshot/ownership API в pixi-3d и provider registry | PX03,PX06 | Точные geometry/matrices/owner/generation без private engine чтения; paused initial state, внешние writes policy, release/reuse/reset; обычный sync без debug-ветки |
| PX16 | Exact instance picker и geometry cache, совместное сравнение с direct hits | PX10,PX12,PX15 | Перекрытия, повороты/negative scale, closest world hit, скрытые slots, outdated async result, BVH cancel; unsupported/proxy accuracy явные |
| PX17 | Batch inspector, отдельная подсветка instance, focus и переход slot↔entity | PX13,PX15,PX16 | Другие instances/shared material не меняются, tint/overlay восстанавливается, slot reuse безопасен; frame bounds выбранного instance |
| PX18 | Сквозная lifecycle/safety интеграция всех режимов | PX11–PX17 | Два мира с одинаковыми numeric IDs, multi-canvas, смена frame, DOM detach, destroy/load/reset/HMR, lease expiry без polling, repeated dispose; нет удержанных roots |
| PX19 | Аудит отключённого режима и production matrix | PX05–PX18 | 0 новых listener/ticker/clock/scan/GPU allocations при off; hook restoration, shape/hot-body сравнение где применимо; Vite/esbuild/webpack все JS/maps; реальные 2D/3D frame workloads и heap evidence |
| PX20 | Browser acceptance suite и воспроизводимые demos | PX11–PX19 | Реальный Chrome: 2D, direct 3D, batched 3D, большие сцены, camera/input cases; CPU DTO unit tests не подменяют renderer acceptance |
| PX21 | Полные пользовательские руководства EN/RU/ES и свежие screenshots | PX13–PX20 | Установка npm+расширения, world-only setup, каждый инструмент/accuracy/cleanup; без служебных статусов, pixels/layout отчётов; ссылки/примеры проверены |
| PX22 | Release readiness отдельного npm-пакета и совместимость расширения | PX19–PX21 | Verified versions/peers, tarball consumers, release artifacts/checksums и rollback; перечень нужных Pixi/protocol версий; публикация только отдельно разрешённым действием |

## Этапы и параллельная работа

1. **Контракты и доказательства:** PX01–PX04. До завершения не закреплять UI/protocol вокруг неподтверждённого batch API.
2. **Основа:** PX05–PX09. Пакеты и contexts, providers и дерево.
3. **Полный direct workflow:** PX10–PX14. Выбор, подсветка, инспекция, диагностика.
4. **Batch workflow:** PX15–PX17. Отдельная полноценная вертикаль.
5. **Приёмка и выпуск:** PX18–PX22. Этап не закрывается только unit tests.

До трёх implementation-агентов `gpt-6-luna`, medium, по действующим правилам репозитория. После PX04: A — provider runtime/2D; B — 3D/batch; C — Chrome UI. Родитель владеет protocol, export maps, lockfile, composition root и интеграцией. Назначать конкретные файлы; общий registry/protocol не редактировать одновременно. Перф-аудит и review выполняются после стабилизации соответствующего слоя.

## Общий Definition of Done

- Все PX-задачи закрыты с evidence; не только happy path direct objects.
- Работают все заявленные типы представлений; ограничения geometry/shader accuracy описаны конкретно.
- Обработчик или snapshot никогда не перенаправляет старый entity/slot ID на нового владельца.
- Нет фонового обхода сцены, debug listeners и frame hooks при выключенном инструменте; teardown проверен в Chrome.
- Picking использует отображаемую сцену, не предсказанные логические координаты.
- Общая инспекция read-only; focus и временный visual overlay отделены от игровой логики.
- Runtime/npm package, интеграции и Chrome UI имеют явно проверенную совместимость. Никаких автоматических core/npm/Store релизов из build/test.

## Статус этого документа

Реализованы адаптер, протокол, панель и тестовые сцены. Статус выпуска зависит от проверки согласованных версий интеграций и закреплённого исходного checkout. Публикация не выполнялась. Основной план ECS DevTools остаётся отдельным: [38 задач](chrome-devtools-implementation-plan.ru.md), [автоподключение](auto-discovery.ru.md), [протокол адаптера](../packages/devtools/CONTRACT.md).

### Свидетельства реализации

| Задачи | Где проверять |
| --- | --- |
| PX01–PX04 | [Контракт и ограничения](renderer-provider-contract.md), [протокол](../packages/devtools/src/protocol.ts), [проверки сессий](../packages/devtools/test/renderer-lifecycle.test.ts) |
| PX05–PX08 | [Пакет](../packages/devtools-pixi), [2D](../packages/devtools-pixi/src/provider-2d.ts), [3D](../packages/devtools-pixi/src/provider-3d.ts), TypeScript и runtime-тесты |
| PX09–PX14 | [Панель Scene](../apps/chrome/src/views/scene.ts), [UI lifecycle](../apps/chrome/test/scene-lifecycle.test.ts), [общий provider](../packages/devtools-pixi/src/common.ts) |
| PX15–PX18 | [Точный выбор](../packages/devtools-pixi/src/exact-pick.ts), [runtime-тесты](../packages/devtools-pixi/test), проверка lease при запросе и освобождение по таймеру |
| PX19 | `npm run check:production`, отчёт [Pixi production](../reports/pixi-production.json), [CPU sync benchmark](../reports/pixi-sync.json) |
| PX20 | [Сцены](../fixtures/pixi) с режимами 2D, direct 3D и batch; Chrome проверен на 2D, direct 3D и batch; [2D](images/pixi-2d-scene.png), [3D](images/pixi-3d-scene.png), [batch](images/pixi-batch-scene.png) |
| PX21 | Руководства пакета [EN](../packages/devtools-pixi/README.md), [RU](../packages/devtools-pixi/README.ru.md), [ES](../packages/devtools-pixi/README.es.md) |
| PX22 | [Чеклист выпуска](pixi-release-checklist.ru.md), `npm run check:pack` и SHA-256 в отчёте после успешного прогона |

Наличие файлов само по себе не подтверждает браузерную приёмку и доступность версий в npm. Перед выпуском завершить проверки из чеклиста на закреплённых исходниках.
