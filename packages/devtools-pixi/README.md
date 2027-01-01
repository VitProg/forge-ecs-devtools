# PixiJS DevTools

[Русский](README.ru.md) · [Español](README.es.md)

Inspect ForgeECS views in PixiJS 8 and Pixi 3D from the ForgeECS Chrome DevTools panel. Install the Chrome extension and the development package alongside your rendering integration.

```sh
npm install --save-dev @forge-ecs/devtools-pixi
```

Use matching ForgeECS core and rendering integration versions. A 2D application uses @forge-ecs/pixi and pixi.js. A 3D application uses @forge-ecs/pixi-3d and @pixi/3d alongside pixi.js. The adapter does not install a 3D renderer for a 2D application.

Attach the world in a development-only branch after creating its rendering features.

```ts
if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools-pixi');
    const connection = attachDevtools(world);
    import.meta.hot?.dispose(() => connection.dispose());
}
```

Open Chrome DevTools, choose ForgeECS and select the world. The Scene tab lists render contexts for that world. Select a context to browse its tree or search the whole scene. Expand nodes to load their children. Unowned nodes remain inspectable without an ECS link.

Use Pick on canvas to select a rendered object. Hover to preview it, click to select and press Escape to cancel. Picking is temporary and does not change gameplay selection. Open entity navigates to the ECS inspector. From an entity, use View to inspect its available representations. Pin a view or return to the previous view as needed.

The inspector shows reported local/world and logical/rendered values, visibility evidence and available resource information. Unknown visibility causes remain unknown. A batch slot is valid only for its current lease. Select an individual slot to inspect its owner and bounds. Camera framing is available when the application supplies a focus controller and occurs only when you press the framing action.

Picking follows geometry and visibility policies. Masks, custom shaders, deformation and transparency can differ from the final pixel. Unsupported geometry or missing evidence must be treated as unavailable. Resource summaries do not measure GPU memory or draw calls.

Leaving Scene, hiding the panel or disposing the connection releases the inspection session. Renderer resources remain owned by the application. Dispose the connection before destroying or replacing its world.

## Renderer setup

Pass the renderer when creating a feature to enable canvas picking and overlays. For 3D also pass the specific View3D. A focusBounds callback delegates camera movement to your own camera controller. Each feature can use its own canvas or viewport.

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

Omit focusBounds when the application does not support framing. If features are recreated, discovery updates when Scene opens. You can also call `connection.refreshRenderers(world)`. For custom renderers, pass `rendererProviders(world, worldId)` in the options to attachDevtools.

## Scene examples

The live Pixi fixture shows the panel beside the canvas.

![2D child selection and texture inspection](images/pixi-2d-scene.png)
![3D batch instance inspection](images/pixi-batch-scene.png)

![Direct 3D transform and geometry](images/pixi-3d-scene.png)

## 3D highlighting

Selecting a supported 3D mesh or batch slot shows a depth-tested cyan outline with a soft outer layer. Occluding geometry can hide the outline. Unsupported targets use the screen-space bounds highlight. The inspector releases its outline when highlighting ends and leaves gameplay materials and geometry unchanged.
