# Guía de ForgeECS DevTools

[Inicio](../README.es.md) · [English](guide.md) · [Русский](guide.ru.md)

El panel de Chrome inspecciona mundos ForgeECS registrados explícitamente. Es de solo lectura y funciona con el adaptador de desarrollo en la página.

Las imágenes muestran el panel con datos de **Preview fixture**, identificado como tal. Ilustran la interfaz y no una captura de gameplay en vivo ni el área exterior de Chrome.

## Instalación gratuita desde GitHub

1. Abre [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases). En **Assets**, descarga `forge-ecs-devtools-chrome.zip` y `forge-ecs-devtools-0.1.2.tgz` para la versión 0.1.2. Evita **Source code (zip)**, que contiene el repositorio. Comprueba las notas de la versión y conserva ambos archivos.
2. Extrae el ZIP en una carpeta permanente. Localiza la carpeta que contiene directamente `manifest.json`, `devtools.html`, `panel.html`, `assets` e `icons`. No selecciones el ZIP ni la carpeta superior. Mantén esa carpeta en su ubicación mientras la extensión esté instalada.
3. Abre `chrome://extensions` en Chrome y activa **Developer mode**.
4. Pulsa **Load unpacked** y selecciona la carpeta que contiene `manifest.json`. Chrome conservará la referencia a esa carpeta. Comprueba que aparece ForgeECS DevTools sin errores. Si la organización bloquea Developer mode, consulta al administrador.
5. Instala el adaptador en tu aplicación con `npm install --save-dev ./forge-ecs-devtools-0.1.2.tgz`, sustituyendo el nombre por el archivo descargado. Conserva la versión de core que usa tu aplicación. Si necesitas instalar la versión compatible de npm, usa `npm install @forge-ecs/core@0.5.0`.
6. Registra el mundo como se explica en [integración](core-integration.md). Arranca la aplicación en desarrollo, abre DevTools de la página y elige **ForgeECS**. Si no aparece, revisa el menú » y vuelve a abrir DevTools. Selecciona Main frame y después World. Auto controla el intervalo de actualización y Off permite actualizar manualmente.

Esta instalación no requiere Chrome Web Store ni publicación npm. El core 0.5.0 permite la ruta de compatibilidad mediante consultas públicas. Los escaneos y observadores nativos requieren las API disponibles en el código fuente del core más reciente. Para esas funciones, compila ese código y empaquétalo localmente si aún no hay un artefacto compatible disponible.

## Integración y ciclo de vida

Importa el adaptador dinámicamente dentro de una condición eliminable en compilación, como `import.meta.env.DEV` en Vite. Registra únicamente los mundos y definiciones que quieras inspeccionar, con identificadores estables por catálogo. Usa `observeCore: true` para solicitar observadores nativos cuando estén disponibles. Envuelve los callbacks reales con `instrumentSystem` para medirlos. En [integración](core-integration.md) encontrarás ejemplos y el contrato de registro.

Al sustituir un mundo, desmontar la aplicación o recargar módulos mediante HMR, llama a `dispose()` en la conexión. Si el import asíncrono sigue pendiente, impide que conecte después del cierre. Para mundos temporales usa `addWorld` y libera su registro.

En producción elimina tanto el import como el registro mediante una constante de compilación. En esbuild o webpack define una bandera literal según el modo de compilación. Comprueba el grafo y todos los chunks y mapas emitidos, y verifica que la página no expone el bridge. En SSR accede a `window` solo en el cliente.

El siguiente helper recibe el mundo de su propietario y devuelve una función de limpieza. No destruye el mundo. Llama a la función devuelta antes de destruir o sustituir el mundo.

```ts
import type { World } from '@forge-ecs/core';

export function connectDevelopmentTools(world: World) {
    let disposed = false;
    let connection: { dispose(): void } | undefined;

    if (import.meta.env.DEV && typeof window !== 'undefined') {
        void import('@forge-ecs/devtools').then(({ attachDevtools }) => {
            if (disposed) return;
            connection = attachDevtools({
                enabled: true,
                worlds: [{
                    world,
                    label: 'Game',
                    observeCore: true,
                    // descriptors: [{ id: 'position', definition: Position }],
                }],
            });
        }).catch(console.error);
    }

    const dispose = () => {
        disposed = true;
        connection?.dispose();
    };
    import.meta.hot?.dispose(dispose);
    return dispose;
}
```

## Pantallas

### Worlds / Stats

Selecciona un mundo en la barra superior. Revisa sus estadísticas y tipos registrados. **Find entities** abre la búsqueda de entidades para el tipo elegido.

### Entities

![Entidades en tema oscuro](images/entities-dark.png)

Combina **All**, **None** y **Any** para exigir, excluir o aceptar alguno de los tipos. **Add component**, **Add tag** y **Add relation** abren selectores con búsqueda. Escribe parte del nombre, elige el resultado y elimina la condición si ya no la necesitas. Los tipos seleccionados se muestran aparte. El selector excluye los tipos ya elegidos. Hay hasta 50 opciones visibles, así que afina la búsqueda si hace falta.

Las columnas cambian la presentación y no la pertenencia al resultado. Selecciona una entidad para inspeccionarla, fíjala o vuelve a selecciones anteriores. La selección puede quedar fuera del filtro. A partir de 620 px, lista y detalles ocupan paneles de altura completa con desplazamiento independiente y divisor ajustable. En paneles estrechos, **Back to list** vuelve a la lista. Las secciones empiezan abiertas y conservan su estado al actualizar la misma selección. Las secciones Numeric, Multi y Relations permiten explorar valores, entradas y vecinos. El grafo limita profundidad, nodos y aristas. Los índices Multi pueden cambiar al editar entradas.

### Queries

![Consultas en tema oscuro](images/queries-dark.png)

Construye condiciones lógicas y de relaciones con los selectores buscables. **Run query** ejecuta el borrador actual y **Count** cuenta por páginas con un presupuesto de trabajo. Guarda consultas como presets con **Save preset**. **Export draft** e **Import JSON** permiten transferir el borrador. Revisa los tipos sin resolver al reutilizarlas en otra sesión. Las referencias a entidades pertenecen a su sesión y mundo originales.

### Resources y State

**Resources** muestra los recursos registrados. **State** permite inspeccionar datos de estado y comparar observaciones sucesivas.

![Estado en tema oscuro](images/state-dark.png)

Las diferencias observadas cubren rutas escalares visibles entre capturas. Pueden faltar cambios intermedios. **State Change Log** muestra lotes de dispatch capturados cuando hay observación nativa, o registros de la aplicación con su procedencia. No representa cada asignación de campo.

### Events

Consulta los canales y abre **History** para ver registros capturados. Inicia la grabación antes de la acción que quieres estudiar. Los envíos anteriores no se recuperan. Revisa el resultado y la procedencia de cada registro.

### Systems

![Sistemas en tema claro](images/systems-light.png)

Registrar metadatos no mide un sistema. Si aparece **Not instrumented**, envuelve el callback real con el mismo ID registrado. Registra los metadatos de sistemas y activa **Start profiling** para medir las llamadas síncronas envueltas. Las estadísticas corresponden a invocaciones reales del callback. Para un sistema limitado por frecuencia, envuelve el callback interior.

### Settings

Settings permite ajustar densidad, límites de página, precisión y preferencias de sección. Cambia **Theme** entre `system`, `light` y `dark`. El modo system sigue la apariencia de DevTools. Settings permite elegir una URL exacta de iframe directo conocido. Las URL duplicadas o no verificadas se rechazan. **Reset preferences** restablece preferencias locales del panel.

## Captura y límites

La captura es opcional por mundo y flujo. La concesión dura 30 segundos y no se renueva automáticamente. Pulsa **Start recording** o **Start profiling** otra vez para renovarla o reiniciar la captura. Leer el historial o mantener el panel abierto no amplía el plazo. Tras cerrar el panel, la captura vence dentro del plazo restante. El panel no tiene backend ni telemetría. Las preferencias y presets se guardan localmente. Las acciones de copia y exportación requieren intervención del usuario. **Pause** detiene la actualización de la vista, **Clear view** limpia la lista local y **Stop** termina la captura propiedad del panel. Una segunda conexión no puede tomar una captura ocupada.

Los diarios de eventos y estado admiten hasta 1000 registros y 1 MiB por flujo. La vista previa de un registro se limita a 2 KiB. Las pérdidas se indican mediante gaps. Las respuestas tienen un límite de 128 KiB UTF-8. Reduce la página o selecciona una sección si se supera. Las páginas y cursores pueden invalidarse cuando cambia la estructura del mundo. La identidad incluye sesión, mundo, época y generación.

El tamaño de página por sí solo no garantiza un límite de CPU. Los escaneos nativos limitan el trabajo. La ruta antigua puede materializar consultas o listas de relaciones completas y muestra advertencias de coste. Los valores truncados, desconocidos o no capturados aparecen indicados. La lectura evita getters y `toJSON`, aunque proyectores y traps de proxy pueden ejecutar código. No habilites la integración en producción.

Consulta la [política de privacidad](privacy.es.md) para conocer los datos almacenados y las acciones de copia.

## Problemas frecuentes

- **No bridge** — comprueba el modo desarrollo, el import, el registro y la consola de la página. Verifica que inspeccionas el frame correcto.
- **No aparece ForgeECS** — comprueba que la extensión está habilitada y cargada desde la carpeta correcta. Reabre DevTools.
- **Datos ausentes** — registra las definiciones y, si corresponde, proyectores. Revisa las capacidades del core y activa la captura antes de reproducir la acción.
- **Cursor inválido** — vuelve a la primera página. Los cambios estructurales invalidan cursores.
- **Frame no disponible** — comprueba la URL exacta y que sea única entre los frames directos. Los frames anidados y workers no están soportados.
- **UI antigua** — verifica la carpeta cargada, pulsa **Reload** y reabre DevTools. Compara los artefactos con las notas de la versión.
- **Sin mundos o tipos** — comprueba el registro y que no se haya liberado.
- **Panel lento** — reduce filtros, páginas y frecuencia de captura. Revisa las advertencias de materialización y evita proyectores costosos.

## Actualización y desinstalación

Descarga el ZIP y el tarball de la misma versión. Cierra DevTools, sustituye los archivos en la carpeta original de la extensión y pulsa **Reload** en `chrome://extensions`. Instala el nuevo tarball en la aplicación, reinicia el servidor de desarrollo y reabre DevTools. También puedes eliminar la extensión y cargar otra carpeta, aunque las preferencias locales pueden restablecerse. Las actualizaciones son manuales.

Para desinstalar, pulsa **Remove** en `chrome://extensions`. Retira la integración y ejecuta `npm uninstall --save-dev @forge-ecs/devtools` si ya no necesitas el adaptador. Puedes borrar la carpeta extraída después de eliminar la extensión.

## Compilar desde el código fuente

Con Node 24, prepara el core compatible indicado por CI y ejecuta desde DevTools

```sh
npm ci --ignore-scripts
npm run use:core -- /path/to/forge-ecs
npm run check
npm run package:extension
npm run dev
```

Carga `dist/chrome` con **Load unpacked** y abre la URL indicada. `npm run check:pack` genera el tarball en `dist/tarballs`. `npm run preview:panel` solo muestra la interfaz. Las comprobaciones no publican paquetes.
