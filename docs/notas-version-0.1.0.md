Primera versión de **HitoNexo** para Windows: editor de hojas de ruta y mapas visuales de proyectos que funciona sin conexión.

### Incluye
- **Mapas de nodos**: nodos, conexiones con etiqueta, grupos, distribución automática, búsqueda, selección múltiple, duplicar, deshacer/rehacer.
- **Hojas de ruta**: fases, tareas, hitos, estados y dependencias; fechas ajustables arrastrando.
- **Archivos `.hitonexo`** (JSON documentado con versión de esquema e ids estables), guardado atómico y recuperación tras un cierre inesperado.
- **Exportación** del tablero completo a PNG, PDF y SVG, e importación/exportación JSON.
- **Asistentes de IA**: API local en 127.0.0.1 (desactivada por defecto, con token) y adaptador MCP. Cada lote de la IA se deshace en un solo paso.
- **Instalador** por usuario con accesos en Inicio y escritorio y asociación de `.hitonexo` (doble clic para abrir).

### Archivos
- `HitoNexo-Setup-0.1.0.exe`: instalador de Windows (x64).
- `Lanzamiento.hitonexo`: proyecto de ejemplo con un mapa y una hoja de ruta.
- `hitonexo-icono.svg` y `hitonexo.ico`: icono de la aplicación (SVG original y .ico de 16 a 256 px).

### Aviso de SmartScreen
El instalador no está firmado con un certificado de código, así que Windows SmartScreen puede mostrar un aviso la primera vez. Pulsa **Más información → Ejecutar de todas formas**.

Instrucciones completas en el [README](https://github.com/migueljl4/hitonexo-desktop#readme).
