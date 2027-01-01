# PixiJS DevTools

[English](README.md) · [Русский](README.ru.md)

Inspecciona vistas de ForgeECS en PixiJS 8 y Pixi 3D desde el panel ForgeECS de Chrome DevTools. Instala la extensión de Chrome y el paquete de desarrollo junto a la integración de renderizado.

```sh
npm install --save-dev @forge-ecs/devtools-pixi
```

Usa versiones compatibles de ForgeECS core y de la integración. Una aplicación 2D utiliza @forge-ecs/pixi y pixi.js. Una aplicación 3D utiliza @forge-ecs/pixi-3d, @pixi/3d y pixi.js. El adaptador no instala un renderizador 3D para aplicaciones 2D.

Conecta el mundo en una rama de desarrollo después de crear sus funciones de renderizado.

```ts
if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools-pixi');
    const connection = attachDevtools(world);
    import.meta.hot?.dispose(() => connection.dispose());
}
```

Abre Chrome DevTools, elige ForgeECS y selecciona el mundo. Scene muestra sus contextos de renderizado. Selecciona un contexto para explorar el árbol o buscar en toda la escena. Expande los nodos para cargar sus hijos. Los nodos sin propietario ECS también se pueden inspeccionar.

Pick on canvas permite seleccionar objetos renderizados. Pasa el puntero para previsualizar, haz clic para seleccionar y pulsa Escape para cancelar. La selección del juego no cambia. Open entity abre el inspector ECS. El bloque View de una entidad muestra sus representaciones. Puedes fijar una vista o volver a la anterior.

El inspector muestra valores locales, mundiales, lógicos y renderizados disponibles, datos de visibilidad y recursos. Las causas desconocidas siguen siendo desconocidas. Un slot de batch solo es válido durante su lease actual. Selecciona un slot para ver su propietario y límites. El encuadre de cámara requiere un controlador de la aplicación y se ejecuta mediante una acción explícita.

La selección utiliza geometría y visibilidad. Máscaras, shaders, deformación y transparencia pueden diferir del píxel final. La geometría no compatible o sin datos permanece sin identificar. Los resúmenes no miden memoria GPU ni draw calls.

Al salir de Scene, ocultar el panel o cerrar la conexión se libera la sesión. La aplicación conserva sus recursos de renderizado. Libera la conexión antes de destruir o reemplazar el mundo.

## Configuración del renderizador

Pasa renderer al crear la feature para habilitar la selección en canvas y el resaltado. En 3D pasa también el View3D concreto. El callback focusBounds delega el movimiento de cámara al controlador de la aplicación. Cada feature puede utilizar su propio canvas o viewport.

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

Sin focusBounds no hay encuadre. Scene descubre los contextos al abrirse después de recrear las features. También puedes llamar a `connection.refreshRenderers(world)`. Para un renderizador personalizado pasa `rendererProviders(world, worldId)` en las opciones de attachDevtools.

## Ejemplos de Scene

Las capturas muestran el panel junto al canvas de una escena Pixi activa.

![Selección de un hijo y textura 2D](images/pixi-2d-scene.png)
![Inspección de una instancia 3D batch](images/pixi-batch-scene.png)

![Transformación y geometría 3D directa](images/pixi-3d-scene.png)

## Resaltado 3D

Al seleccionar una malla o posición de lote compatible se muestra un contorno cian con prueba de profundidad y una capa exterior suave. La geometría que lo tapa puede ocultar el contorno. Los objetivos no compatibles usan un marco en pantalla. Al terminar, el inspector libera sus recursos sin modificar los materiales ni la geometría del juego.
