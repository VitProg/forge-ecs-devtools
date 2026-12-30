# Контракт runtime v1

Импорт `@forge-ecs/devtools/protocol` содержит только wire DTO и константы. Импорт `@forge-ecs/devtools` не подключает bridge автоматически. Для production используйте guarded dynamic import из development-ветки приложения.

```ts
if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools');
    const connection = attachDevtools({
        enabled: true,
        worlds: [
            {
                world,
                label: 'Game',
                descriptors: [{ id: 'position', definition: Position }],
                resources: [{ id: 'settings', definition: Settings }],
                states: [{ id: 'simulation', definition: Simulation }],
                events: [{ id: 'pulse', definition: Pulse }],
                systems: [{ id: 'move', label: 'Movement', phase: 'update' }],
                observeCore: true,
            },
        ],
    });
    const worldId = connection.worldId(world)!;
    const measuredMove = connection.instrumentSystem(worldId, 'move', move);
    // Передайте measuredMove в существующую регистрацию системы.
    // При остановке приложения вызовите connection.dispose().
}
```

Регистрация использует определения приложения и не вызывает фабрики компонентов. `addWorld(config)` возвращает `{worldId, dispose}` для позднего подключения. Повторное подключение получает новый ID. `dispose` снимает bridge и наблюдателей. Подключение второго bridge одновременно возвращает BUSY. `enabled: false` не регистрирует миры и не создаёт глобальный bridge.

`instrumentSystem(worldId, id, fnOrObject)` измеряет реальные вызовы update при активной systems lease. `instrumentDefinition(worldId, id, definition)` возвращает результат core createSystem с изолированным контекстом. Метаданные регистрации задаёт приложение. Одинаковая функция может иметь несколько ID. Измерения хранят до 120 последних samples на систему и 10000 на мир. Calls/mean/max относятся к измеренным вызовам, p95 к сохранённым samples.

## Чтение

Bridge доступен как `globalThis.__FORGE_ECS_DEVTOOLS__.request(request)`. Envelope содержит `v: 1`, строковый `id`, `op`, необязательные `worldId` и `args`. Ответ содержит `v`, `id`, `sessionId`, `ok`, `capturedAt`, `data` либо `error: {code,message}`. Время — миллисекунды Date.now(). ID мира включает nonce сессии. Entity handle содержит worldId, epoch, id и generation. Старые ссылки не перенаправляются на новую сущность.

| Операция                                          | Аргументы                                                |
| ------------------------------------------------- | -------------------------------------------------------- |
| handshake, listWorlds                             | Для списка доступны limit, cursor                        |
| describeWorld                                     | worldId в envelope                                       |
| listDescriptors                                   | kind, search, limit, cursor                              |
| listEntities, query, countQuery                   | filter, limit, cursor, workBudget                        |
| inspectEntity                                     | handle, sections, descriptorId, direction, limit, cursor |
| inspectGraph                                      | handle, relationId, maxDepth, maxNodes, maxEdges         |
| listResources, listState, listEvents, listSystems | limit, cursor                                            |
| inspectResource, inspectState, inspectSystem      | resourceId, stateId или systemId соответственно          |
| describeCapture, setCapture                       | setCapture принимает stream, enabled, owner              |
| readEvents, readStateChanges                      | afterSequence, limit, channelId или stateId              |

Списки возвращают `{items,nextCursor,hasMore,total?}`. Запросы используют AST из protocol.ts. Пустые all/none/and истинны, any/or ложны. Неизвестный descriptor или устаревшая цель отклоняются. Count возвращает накопленный count, exact и nextCursor. Страницы инвалидируются при изменении структуры мира или фильтра. Сканирование ограничено числом посещённых слотов и кооперативным временем 4 мс. Старый core без scanEntities использует публичный query с возможной полной материализацией. Это отражается в costWarning. Пользовательский EntitySource обязан возвращать ревизию и соблюдать maxVisited.

Projector вызывается только явно, при чтении соответствующего значения или активном capture. Он может вернуть `entityLink(handle)` для явной ссылки. Без projector сериализуются только собственные enumerable data properties. Accessors и toJSON не вызываются. Циклы представлены ссылками, неподдерживаемые значения и ограничения — отдельными узлами. Proxy traps могут исполняться при reflection и перехватываются при ошибке. Размер ответа ограничен 128 KiB UTF-8. При превышении уменьшите страницу или выберите раздел.

Для Multi можно предоставить `revision(entity)`. Без неё индекс имеет статус untracked-index и не является устойчивой идентичностью при изменениях записей. При наличии публичного scanRelations инспектор, граф и запросы используют ограниченное чтение связей. Native cursors хранятся на стороне adapter в ограниченном кеше, одноразовые и истекают через 30 секунд. Для старого core публичные targets/sources могут копировать все ссылки до применения лимита, что отмечается costWarning. Запрос при превышении бюджета связей завершается LIMIT_REACHED, в том числе внутри NOT. Для opaque resource используйте projector, а для различения зарегистрированного undefined и отсутствия передайте `present`. Связь со state задаётся `stateId` и проверяется по токену ресурса.

`inspectState` с `observe: true` сравнивает два захваченных дерева и возвращает observed differences. Это выборочные наблюдения, промежуточные записи могут быть пропущены. Truncated и unsupported ветки помечаются несравнимыми. Чтение не сбрасывает dirty.

## Запись

`setCapture` принимает stream events, state или systems и owner. Lease действует 30 секунд, повторный вызов того же owner продлевает запись. Чтение lease не продлевает. Второй owner получает BUSY. Все операции capture и чтения требуют worldId и изолированы по миру. При истечении новые значения не снимаются. Журналы events/state ограничены 1000 записями и 1 MiB каждый, preview записи — 2 KiB. read возвращает sequence, gap и границы доступных записей.

`observeCore: true` подключает публичные core observers, если они доступны. События отражают стадии before/completed/failed, dispatch — before-send/committed/rolledback. Это не журнал всех изменений полей. Для app-owned границ доступны `recordEvent` и `captureState` с provenance app-mark/app-observation. Без observers внутренние отправки не обнаруживаются. Production не должен подключать эти hooks.
