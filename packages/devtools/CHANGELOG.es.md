# Changelog

## 0.2.0 — 2027-01-01

- Cambio incompatible: se elimina la opción de mundo `entityLabel`. Los nombres de entidades proceden de los metadatos `toString` de los componentes; traslade sus formateadores a la definición del componente.
- Las listas de entidades y resultados de consultas se ajustan a paneles estrechos, con navegación por teclado y ayudas con los nombres completos.
- Raw data incorpora un visor JSON local con resaltado y nodos plegables. Las rutas abiertas se conservan al actualizar; la copia mantiene el JSON original.
- El indicador de captura permanece estable durante la actualización automática; la hora se muestra en su ayuda.
- El archivo de la extensión incluye los avisos de licencia de terceros.

Instale el ZIP de la extensión de esta versión y recargue la extensión descomprimida. El adaptador opcional de Pixi se publica por separado como `@forge-ecs/devtools-pixi` 0.2.0. Esta versión no publica el paquete core.
