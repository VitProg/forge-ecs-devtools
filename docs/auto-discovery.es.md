# Conexión mediante el mundo

[English](auto-discovery.md) · [Русский](auto-discovery.ru.md)

Esta API nueva está en el código fuente y todavía no forma parte del adaptador npm 0.1.2. También requiere un core con `World.getCatalog()`. La publicación de core es independiente.

```ts
const connection = attachDevtools(world);
```

No se necesitan catálogos del adaptador ni envolturas de sistemas. Se descubren automáticamente componentes, tags, Numeric/Multi, relaciones, recursos, estados, eventos y sistemas registrados. Los registros posteriores aparecen al actualizar el panel. Los nombres iguales no fusionan tipos distintos.

Mantén la importación y la conexión dentro de la condición de desarrollo de la aplicación. Llama a `connection.dispose()` durante HMR, al cerrar o antes de sustituir el mundo. Se conservan `AttachOptions` y los proyectores personalizados. Si core no proporciona el catálogo, la conexión informa de la capacidad ausente en lugar de mostrar un mundo vacío.

## Nombres y descripciones opcionales

```ts
const Position = component(() => ({ x: 0, y: 0 }), {
    name: 'Posición',
    description: 'Coordenadas del mundo, en metros.',
});

const Active = tag({ name: 'Activo', description: 'Participa en la simulación.' });
const Movement = createSystem(updateMovement, {
    name: 'Movimiento',
    description: 'Actualiza posiciones según la velocidad.',
});
```

Los mismos metadatos opcionales están disponibles para recursos, eventos, estados y objetos de sistema. No cambian la identidad ni son necesarios para descubrir registros. Las descripciones se muestran como texto.

## Captura y desconexión

Los observadores de eventos, estado y sistemas se instalan solo durante la captura o el perfilado. Stop, el vencimiento de la concesión de 30 segundos, la retirada del mundo y `dispose()` cancelan las suscripciones y temporizadores. Fuera de la captura no quedan observadores nativos. La instrumentación manual sigue disponible y no duplica las muestras automáticas.

Se conservan los métodos de ejecución habituales y la forma de los registros de sistemas. Los metadatos y el estado de diagnóstico se guardan en WeakMaps perezosos. Sin observadores no se consulta el reloj; al cancelar se restauran las funciones originales. El [informe reproducible](auto-discovery-audit.md) documenta las mediciones y sus límites, sin prometer tiempos idénticos en todos los dispositivos.

Para probarlo en Chrome, compila los fuentes correspondientes de core y DevTools, ejecuta `npm run dev` y abre `/auto.html`. El ejemplo utiliza exactamente `attachDevtools(world)`, sin catálogos del adaptador.
