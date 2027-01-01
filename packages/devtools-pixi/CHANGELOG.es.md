# Changelog

## 0.2.0 — 2027-01-01

- Se añaden contornos 3D con prueba de profundidad y un halo cian suave para mallas compatibles y posiciones batch válidas mediante `@forge-ecs/pixi-3d` 0.2.2. Los demás destinos conservan el resaltado de límites.
- Los recursos de resaltado se crean solo durante la inspección y se liberan con su sesión, incluso tras la creación asíncrona o la invalidación del destino. Las mallas auxiliares quedan fuera del árbol y de la selección.
- Se mantienen las entradas opcionales para 2D y 3D sin incorporar un motor 3D a aplicaciones 2D ni instrumentación a las compilaciones de producción.
- Cambio incompatible: se requiere el adaptador base `@forge-ecs/devtools` ^0.2.0. Se elimina la opción heredada de mundo `entityLabel`; traslade los nombres personalizados a los metadatos `toString` del componente.

El panel Chrome se distribuye con DevTools 0.2.0. Esta versión no publica core.
