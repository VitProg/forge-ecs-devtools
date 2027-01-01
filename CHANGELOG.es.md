# Historial de cambios

## 0.2.0

- Cambio incompatible: los nombres de entidades proceden de los metadatos de componentes; se elimina la opción de mundo `entityLabel`. Traslade el formato a los metadatos `toString` del componente.

- Las listas compactas de entidades y consultas se ajustan a paneles estrechos, con navegación por teclado y nombres completos en las ayudas.
- Se añade un visor JSON con resaltado, nodos plegables y conservación de las rutas abiertas al actualizar.
- El estado de la captura permanece estable durante la actualización automática; la hora se muestra en una ayuda.
- El adaptador opcional de Pixi añade contornos 3D con prueba de profundidad y un halo suave; los destinos no compatibles conservan el resaltado de límites.

## 0.1.3

- Se añaden el inspector Scene y la inspección opcional de PixiJS 2D/3D y batch mediante `@forge-ecs/devtools-pixi` 0.1.0.
- Se añaden selección, resaltado, encuadre explícito y navegación entre entidades y escena con sesiones limitadas.
- Los metadatos, las transformaciones y los valores capturados se muestran como campos. Mejoran los inspectores anidados, las listas y las barras de herramientas.
- Se añade desplazamiento de pestañas con el ratón, indicadores de desbordamiento y navegación por teclado. Las secciones abiertas se conservan al actualizar.

## 0.1.2

- Se añaden paneles adaptables, filtros de descriptores con búsqueda, secciones persistentes y guías traducidas.
- Mejoran la navegación de entidades y catálogos, la paginación y la accesibilidad.

## 0.1.1

- Se renueva el aspecto con temas claro y oscuro al estilo de Chrome DevTools.
- El modo system sigue el tema de DevTools y la vista independiente utiliza el del sistema operativo.
- Los menús desplegables se conservan durante las actualizaciones automáticas.

## 0.1.0

- Primera versión del adaptador y del panel de Chrome para entidades, consultas, recursos, estados, eventos y sistemas.
