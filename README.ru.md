# ForgeECS DevTools

[English](README.md) · [Español](README.es.md)

Расширение Chrome и дополнительный development-адаптер для [ForgeECS](https://github.com/VitProg/forge-ecs). Панель показывает явно зарегистрированные миры, сущности, запросы и диагностические журналы.

## Установка

1. Скачайте ZIP расширения и .tgz адаптера из одного [GitHub Release](https://github.com/VitProg/forge-ecs-devtools/releases). Скачайте `forge-ecs-devtools-chrome.zip`, а не автоматически созданный Source code ZIP. Распакуйте его в постоянную папку.
2. Откройте `chrome://extensions`, включите **Developer mode**, нажмите **Load unpacked** и выберите папку, непосредственно содержащую `manifest.json`.
3. В проекте приложения установите скачанный адаптер, указав фактический путь к файлу.

```sh
npm install --save-dev ./forge-ecs-devtools-0.1.2.tgz
```

4. Подключите мир внутри development guard по [инструкции интеграции](docs/core-integration.md). Откройте DevTools страницы и вкладку **ForgeECS**.

Адаптер пока не опубликован в npm. Распространение расширения ведётся через GitHub Releases без Chrome Web Store. Core 0.5.0 поддерживает legacy fallback. Native scans и наблюдение dispatch доступны при использовании сборки core с соответствующими публичными API. Используйте ZIP и .tgz из одного релиза.

## Руководства

- [Полное руководство на русском](docs/guide.ru.md)
- [English guide](docs/guide.md) и [Guía en español](docs/guide.es.md)
- [Подключение core](docs/core-integration.md) и [контракт адаптера](packages/devtools/CONTRACT.md)
- [Панель Chrome](docs/chrome-guide.md)
- [Проверки и ограничения](docs/verification.md), [производительность](docs/performance.md), [статус задач](docs/implementation-status.md)
- [Инструкция выпуска](docs/release.md)

Скриншот показывает панель на демонстрационных данных Preview fixture.

![Entities в тёмной теме, Preview fixture](docs/images/entities-dark.png)

## Разработка

Нужны Node 24 и npm. Для native возможностей соберите соответствующую версию исходников core в соседнем каталоге.

```sh
npm ci --ignore-scripts
npm run use:core -- ../forge-ecs
npm run check
npm run package:extension
npm run dev
```

Откройте адрес fixture из терминала. Загрузите `dist/chrome` через **Load unpacked** и откройте ForgeECS в DevTools страницы. `npm run preview:panel` запускает отдельный демонстрационный preview. Архив расширения находится в `dist/forge-ecs-devtools-chrome.zip`, локальные пакеты — в `dist/tarballs`.

`npm run check` проверяет типы, сборки, runtime/DOM, production isolation и установку из tarballs. `npm run report` записывает измерения Node. Автоматические тесты дополняют ручную проверку Chrome, визуального поведения, frame-time и heap. Команды сборки ничего не публикуют.

## Документация проекта

- [План реализации: 38 задач](docs/chrome-devtools-implementation-plan.ru.md)
- [Технические чеклисты](docs/chrome-devtools-work-checklists.ru.md)
- [Спецификация интерфейса](docs/chrome-devtools.ru.md)

Адаптер загружается динамически внутри compile-time development guard и освобождается при teardown/HMR. Инспекция доступна только для зарегистрированных данных. Публичные observers core имеют небольшую общую стоимость кода и проверок. Проверка production охватывает граф модулей и все выходные JS/map chunks.
