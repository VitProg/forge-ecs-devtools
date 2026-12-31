# ForgeECS DevTools

[English](README.md)

Chrome DevTools extension and an optional development integration package for [ForgeECS](https://github.com/VitProg/forge-ecs).

**Версия: 0.1.1.** Компактное нейтральное оформление в стиле Chrome DevTools, светлая/тёмная темы и следование теме DevTools в режиме `system`. Селекты сохраняются при автообновлении. Адаптер, восемь экранов, диагностика, fixtures и упаковка проходят автоматические проверки. Состояние npm/Chrome Web Store публикаций — в [инструкции выпуска](docs/release.md).

## Установка релиза

ZIP расширения и tarball адаптера доступны через [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases/tag/v0.1.1). Распакуйте ZIP и загрузите папку через `chrome://extensions` → Developer mode → Load unpacked.

Для native scans и точных event/state diagnostics нужен core 0.5.1+. Пока npm-публикация ожидает авторизации, скачайте core tarball из [его релиза](https://github.com/VitProg/forge-ecs/releases/tag/v0.5.1) и установите оба пакета напрямую:

```sh
npm install ./forge-ecs-core-0.5.1.tgz
npm install --save-dev ./forge-ecs-devtools-0.1.1.tgz
```

Далее подключите миры по [инструкции](docs/core-integration.md), обязательно внутри development guard. В Chrome Web Store расширение ещё не опубликовано.

## Сборка и запуск

Нужны Node 24 и npm. Для разработки из исходников соберите core 0.5.1+ в соседнем каталоге `forge-ecs`. CI закрепляет соответствующий source commit. Legacy fallback старого core предоставляет меньше возможностей.

```sh
npm ci --ignore-scripts
npm run use:core -- ../forge-ecs
npm run check
npm run package:extension
npm run dev
```

Откройте адрес fixture из терминала (обычно `http://localhost:5173`). В `chrome://extensions` включите Developer mode, выберите Load unpacked → `dist/chrome`, затем вкладку ForgeECS в DevTools страницы. В fixture есть два мира и реальные данные. `npm run preview:panel` показывает отдельно помеченный offline preview.

Архив расширения: `dist/forge-ecs-devtools-chrome.zip`; локальные tarballs: `dist/tarballs`. `npm run check:pack` проверяет новую установку из tarballs. Сборка и тесты ничего не публикуют.

## Реализовано

- Worlds / Stats, Entities с фильтрами, колонками, pin и историей выбора.
- Numeric, Multi, связи и ограниченный граф.
- Логические/relation Queries, incremental count, presets и remap типов.
- Resources, State Explorer, observed differences, State Change Log.
- Events channels/history и профилирование синхронных Systems с явным включением записи.
- Настройки, темы, reconnect и выбор известного уникального direct frame.

Показываются явно зарегистрированные типы. Инспекция read-only. Отсутствующие данные, недоступная native history и неполные выборки обозначены явно.

## Документы

- [Полный план: 38 задач](docs/chrome-devtools-implementation-plan.ru.md).
- [Подробные технические чеклисты](docs/chrome-devtools-work-checklists.ru.md) — подэтапы задач, не отдельные назначения.
- [Техническое задание и описание интерфейсов](docs/chrome-devtools.ru.md).
- [Подключение core](docs/core-integration.md), [контракт адаптера](packages/devtools/CONTRACT.md), [панель Chrome](docs/chrome-guide.md).
- [Проверки и ограничения](docs/verification.md), [состояние задач и приёмки](docs/implementation-status.md).
- UI-сценарии референсов описаны текстом в ТЗ. Исходные игровые скриншоты не публикуются.

## Направление

Внешний npm adapter `@forge-ecs/devtools` явно регистрирует миры, типы, state/resources и необходимые readers/projectors. Chrome extension читает ограниченные snapshots через версионированный протокол.

Development-интеграция подключается внутри compile-time guard, а при teardown/HMR отключается. `npm run check:production` проверяет Vite/esbuild/webpack, module graphs и все JS/map chunks с negative controls. Публичные core observers не зависят от DevTools, но имеют небольшую общую стоимость кода/проверок: абсолютный ноль overhead не обещается.

`npm run check` выполняет typecheck, сборки, runtime/DOM integration tests, production matrix и packed-consumer validation. `npm run report` записывает Node-измерения в `reports`. По актуальному запросу пользователя Chrome проверяется после реализации; визуальная проверка, frame-time и heap-retainers не выдаются за завершённые DOM-тестами.
