# Política de privacidad de ForgeECS DevTools

ForgeECS DevTools es una herramienta de desarrollo para el navegador que permite inspeccionar aplicaciones ForgeECS. La aplicación conecta explícitamente un adaptador a un mundo ECS. Por defecto, el adaptador descubre automáticamente los tipos registrados en Core y expone datos de diagnóstico en la página inspeccionada. La extensión lee estos datos al inspeccionar la página.

## Datos tratados

Los datos inspeccionados pueden incluir identificadores de mundos y entidades, valores de componentes, recursos y estados, contenido de eventos y diagnósticos de sistemas. Su contenido depende de los tipos registrados en el mundo ECS, sus valores y las funciones de diagnóstico activadas, y puede incluir información de la aplicación. La extensión utiliza estos datos para mostrar resultados y capturar diagnósticos localmente cuando el desarrollador activa la grabación.

La extensión almacena las preferencias de interfaz, las URL de frames conocidos introducidas por el usuario y los presets de consultas en el almacenamiento local de extensiones de Chrome. Estos ajustes permanecen en el dispositivo hasta que se eliminan o restablecen. Los presets pueden contener identificadores y filtros de consultas. Los resultados y el historial de captura se mantienen durante la sesión de inspección activa. El adaptador puede conservar sus búferes de diagnóstico limitados en la memoria de la aplicación inspeccionada mientras está conectado.

## Compartición y control

La extensión no tiene servidor, analítica, publicidad ni telemetría. No envía datos inspeccionados a servicios remotos. Las acciones de copia y exportación de consultas iniciadas por el usuario pueden colocar datos seleccionados en el portapapeles. El usuario controla cualquier compartición posterior.

La grabación es opcional y dura 30 segundos por concesión. El panel no la renueva automáticamente: pulsa Start recording o Start profiling otra vez para renovarla o reiniciarla. Leer el historial o dejar el panel abierto no amplía el plazo. Stop termina la captura de su propietario; tras cerrar el panel, la captura vence dentro del plazo restante. Restablece las preferencias en Settings, elimina los presets guardados en Queries o elimina la extensión para borrar su almacenamiento local. Los búferes de diagnóstico de la aplicación se liberan al cerrar el adaptador mediante dispose o al cerrar la página.

Para preguntas sobre privacidad, utiliza el [rastreador de incidencias del proyecto](https://github.com/VitProg/forge-ecs-devtools/issues).
