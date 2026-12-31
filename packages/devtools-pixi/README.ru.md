# PixiJS DevTools

[English](README.md) · [Español](README.es.md)

Инспектируйте представления ForgeECS в PixiJS 8 и Pixi 3D через панель ForgeECS в Chrome DevTools. Установите расширение Chrome и пакет разработки рядом с используемой интеграцией рендеринга.

```sh
npm install --save-dev @forge-ecs/devtools-pixi
```

Используйте совместимые версии ForgeECS core и интеграции рендеринга. Для 2D нужны @forge-ecs/pixi и pixi.js, для 3D — @forge-ecs/pixi-3d, @pixi/3d и pixi.js. Адаптер не устанавливает 3D-рендерер для 2D-приложения.

Подключайте мир только в режиме разработки после создания его rendering features.

```ts
if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools-pixi');
    const connection = attachDevtools(world);
    import.meta.hot?.dispose(() => connection.dispose());
}
```

Откройте Chrome DevTools, выберите ForgeECS и мир. Вкладка Scene показывает контексты рендеринга мира. Выберите контекст для просмотра дерева или поиска по всей сцене. Раскрывайте узлы для загрузки детей. Узлы без ECS-владельца доступны для инспекции.

Кнопка Pick on canvas включает выбор на canvas. Наведите указатель для предпросмотра, нажмите для выбора или Escape для отмены. Выбор не меняет игровой selection. Open entity открывает ECS-инспектор. В блоке View сущности доступны её представления. Можно закрепить представление или вернуться к предыдущему.

Инспектор показывает доступные локальные, мировые, логические и отображаемые значения, сведения о видимости и ресурсах. Неизвестная причина остаётся неизвестной. Batch slot действителен только в пределах текущего lease. Выберите slot для просмотра владельца и границ. Кадрирование камеры доступно при наличии контроллера приложения и выполняется по явной команде.

Выбор опирается на геометрию и видимость. Маски, шейдеры, деформации и прозрачность могут отличаться от итогового пикселя. Неподдерживаемая геометрия и отсутствующие сведения остаются недоступными. Сводки ресурсов не измеряют GPU-память и draw calls.

При выходе из Scene, скрытии панели или dispose сессия освобождается. Ресурсы рендерера принадлежат приложению. Освобождайте connection до уничтожения или замены мира.

## Настройка рендерера

Передайте renderer при создании feature для выбора на canvas и подсветки. Для 3D также передайте конкретный View3D. Callback focusBounds передаёт перемещение камеры контроллеру приложения. Каждая feature может использовать свой canvas или viewport.

```ts
createPixiFeature({ parent: app.stage, renderer: app.renderer, position: Position });
createPixi3DFeature({
    parent: view.root,
    view,
    renderer: app.renderer,
    position: Position3D,
    focusBounds: (bounds) => cameraController.frame(bounds),
});
```

Без focusBounds кадрирование недоступно. После пересоздания feature контексты обновляются при открытии Scene. Можно вызвать `connection.refreshRenderers(world)`. Для собственного рендерера передайте `rendererProviders(world, worldId)` в options attachDevtools.

## Примеры Scene

На снимках панель открыта рядом с canvas живой Pixi-сцены.

![Выбор дочернего объекта и текстура 2D](images/pixi-2d-scene.png)
![Инспекция экземпляра 3D batch](images/pixi-batch-scene.png)

![Трансформация и геометрия direct 3D](images/pixi-3d-scene.png)
