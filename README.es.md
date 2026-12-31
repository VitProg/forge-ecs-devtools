# ForgeECS DevTools

[English](README.md) · [Русский](README.ru.md)

Panel de Chrome de solo lectura para inspeccionar mundos [ForgeECS](https://github.com/VitProg/forge-ecs) registrados explícitamente. El adaptador opcional conecta la aplicación de desarrollo con el panel.

## Empezar

1. Descarga desde [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases) los archivos `forge-ecs-devtools-chrome.zip` y `forge-ecs-devtools-0.1.2.tgz` de **Assets**. Evita **Source code**.
2. Extrae el ZIP, abre `chrome://extensions`, activa **Developer mode** y pulsa **Load unpacked**. Selecciona la carpeta con `manifest.json`.
3. Instala el tarball descargado con `npm install --save-dev ./forge-ecs-devtools-0.1.2.tgz`, sustituyendo el nombre por el real. Conserva el core de tu aplicación o instala `@forge-ecs/core@0.5.0` para la ruta de compatibilidad.
4. Sigue [integración](docs/core-integration.md), inicia la aplicación en desarrollo y abre **ForgeECS** en DevTools.

La distribución por GitHub es gratuita. El adaptador no requiere publicación en npm ni Chrome Web Store. Core 0.5.0 utiliza la ruta de compatibilidad. Las API nativas requieren el código fuente reciente del core.

## Funciones

- Worlds / Stats y Entities con filtros, columnas, historial y selección fijada.
- Inspección Numeric, Multi, Relations y grafo limitado.
- Queries con condiciones lógicas y de relaciones, conteos y presets.
- Resources, State, diferencias observadas y State Change Log.
- Events con historial y Systems con medición de callbacks.
- Settings con temas y selección de iframe directo único.

![Entidades en tema oscuro](docs/images/entities-dark.png)

Consulta la [guía completa](docs/guide.es.md) para instalación, capturas, límites y solución de problemas.

## Desarrollo

Con Node 24 y npm, construye primero un checkout del core compatible para las funciones nativas.

```sh
npm ci --ignore-scripts
npm run use:core -- ../forge-ecs
npm run check
npm run package:extension
npm run dev
```

Carga `dist/chrome` como extensión sin empaquetar y abre la URL del fixture. `npm run preview:panel` abre una vista local de demostración. Las comprobaciones no publican paquetes.

## Referencias

- [Guía del panel](docs/guide.es.md)
- [Integración](docs/core-integration.md)
- [Contrato del adaptador](packages/devtools/CONTRACT.md)
- [Privacidad](docs/privacy.es.md)
- [Verificación](docs/verification.md) y [estado](docs/implementation-status.md)

Carga el adaptador solo en desarrollo y libera la conexión al cerrar o recargar módulos. Revisa todos los chunks de producción para confirmar que no contienen el bridge.
