# ForgeECS DevTools

[English](README.md)

Chrome DevTools extension and an optional development integration package for [ForgeECS](https://github.com/VitProg/forge-ecs).

**Статус: проектирование.** В репозитории пока находятся ТЗ, полный план реализации и технические чеклисты. Готовых npm-пакета и Chrome extension ещё нет.

## Документы

- [Полный план: 38 задач](docs/chrome-devtools-implementation-plan.ru.md).
- [Подробные технические чеклисты](docs/chrome-devtools-work-checklists.ru.md) — подэтапы задач, не отдельные назначения.
- [Техническое задание и описание интерфейсов](docs/chrome-devtools.ru.md).
- UI-сценарии референсов описаны текстом в ТЗ. Исходные игровые скриншоты не публикуются.

## Направление

Внешний npm adapter `@forge-ecs/devtools` явно регистрирует миры, типы, state/resources и необходимые readers/projectors. Chrome extension читает ограниченные snapshots через версионированный протокол.

Development-интеграция подключается отдельно и исключается из штатной production-сборки по проверенной build recipe. Основная ECS-библиотека не зависит от DevTools; небольшие public API дополнения рассматриваются только для подтверждённых ограничений.

Цель — полный read-only inspection и diagnostics: Entities/Queries/Relations, Resources, State Explorer/Change Log, Events, Systems profiling, настройки и dev/prod-интеграция. Первая рабочая версия будет этапом пользовательской проверки в браузере; работа продолжается до полного функционала.

## Порядок работы

Начало реализации — T01. У каждой задачи есть зависимости, законченный результат и критерии приёмки. Статусы реализации пока `todo`.

Первая пользовательская проверка — T09. Полная приёмка и выпуск — T37/T38. Публикация планов в этом репозитории не означает выпуск продукта.
