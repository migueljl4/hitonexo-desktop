<p align="center">
  <img src="build/icon.png" alt="Icono de HitoNexo" width="96" height="96">
</p>

<h1 align="center">HitoNexo</h1>

<p align="center">
  Hojas de ruta y mapas visuales de proyectos, en tu escritorio y sin conexión.<br>
  Con un asistente de IA que puede trabajar contigo en el mismo tablero.
</p>

<p align="center">
  <a href="https://github.com/migueljl4/hitonexo-desktop/releases/latest"><img alt="Última versión" src="https://img.shields.io/github/v/release/migueljl4/hitonexo-desktop?label=versi%C3%B3n"></a>
  <img alt="Windows" src="https://img.shields.io/badge/plataforma-Windows-0078D4">
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-green"></a>
</p>

---

HitoNexo es una aplicación de escritorio para Windows para planificar proyectos de forma visual. Un proyecto reúne varios **tableros**, que pueden ser **mapas de nodos** (ideas, dependencias, arquitectura) u **hojas de ruta** sobre una línea temporal (fases, tareas, hitos y dependencias). Todo se guarda en un único archivo `.hitonexo` que puedes copiar, versionar con Git o abrir con doble clic.

Funciona por completo sin internet. Si quieres, puedes activar una API local para que un asistente de IA compatible con **MCP** (como Claude Desktop) lea y edite el proyecto abierto mientras lo ves cambiar en pantalla, y deshacer cada uno de sus pasos con Ctrl+Z.

![Mapa de nodos del proyecto de ejemplo](docs/capturas/mapa-de-nodos.png)

![Hoja de ruta del proyecto de ejemplo](docs/capturas/hoja-de-ruta.png)

## Contenido

- [Funciones](#funciones)
- [Descargar e instalar](#descargar-e-instalar)
- [Uso básico](#uso-básico)
- [Conectar un asistente de IA (MCP)](#conectar-un-asistente-de-ia-mcp)
- [El formato `.hitonexo`](#el-formato-hitonexo)
- [Compilar desde el código](#compilar-desde-el-código)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Estado y hoja de ruta](#estado-y-hoja-de-ruta)
- [Licencia](#licencia)

## Funciones

- **Pantalla de inicio**: al abrir HitoNexo sin un proyecto, crea uno nuevo (vacío o desde el ejemplo), abre uno o elige entre tus **proyectos recientes**. También puedes arrastrar un `.hitonexo` a la ventana.
- **Mapas de nodos**: nodos con forma, color y descripción; conexiones con etiqueta, flechas y estilo; grupos que se mueven juntos y **distribución automática** por capas.
- **Hojas de ruta**: fases plegables, tareas, hitos, estados, progreso y responsables. Las fechas se ajustan arrastrando la barra o sus extremos, y las dependencias se crean arrastrando de una tarea a otra. HitoNexo avisa si una tarea empieza antes de que termine la anterior y rechaza los ciclos.
- **Edición cómoda**: selección múltiple, duplicar, búsqueda (Ctrl+F), zoom, atajos de teclado y deshacer/rehacer de hasta 300 pasos.
- **Archivos seguros**: guardado atómico (un fallo nunca deja el archivo a medias) y **recuperación** de la sesión tras un cierre inesperado.
- **Exportación** del tablero **completo**, no solo lo que se ve en pantalla, a PNG (doble resolución), PDF vectorial y SVG editable. Exportación e importación en JSON.
- **Asistentes de IA**: API local en `127.0.0.1`, desactivada por defecto y protegida con token, y adaptador MCP sin dependencias. Cada cambio de la IA se valida entero antes de aplicarse y se deshace en un solo paso.
- **Instalador para Windows** por usuario, sin permisos de administrador, con accesos directos y la extensión `.hitonexo` asociada.

## Descargar e instalar

1. Descarga `HitoNexo-Setup-<versión>.exe` desde la [página de Releases](https://github.com/migueljl4/hitonexo-desktop/releases/latest).
2. Ejecútalo. El instalador todavía no está firmado, así que Windows SmartScreen puede avisar la primera vez: pulsa **Más información → Ejecutar de todas formas**.
3. Elige la carpeta (por defecto `%LOCALAPPDATA%\Programs\HitoNexo`). Se crean accesos en el menú Inicio y en el escritorio, y los archivos `.hitonexo` se abren con doble clic.

En la misma release encontrarás `Lanzamiento.hitonexo`, un proyecto de ejemplo con un mapa y una hoja de ruta. Con la app instalada también lo abres desde **Archivo → Abrir el proyecto de ejemplo**.

Para desinstalar: **Configuración → Aplicaciones → HitoNexo**. El desinstalador quita también la asociación de archivos.

## Uso básico

### Pantalla de inicio

Si abres HitoNexo sin un archivo (desde el menú Inicio o el acceso directo), aparece la pantalla de inicio:

![Pantalla de inicio con proyectos recientes](docs/capturas/pantalla-de-inicio.png)

- **Nuevo proyecto** (Ctrl+N) crea un proyecto vacío; **Crear desde el ejemplo** abre una copia sin título de «Lanzamiento».
- **Abrir proyecto…** (Ctrl+O) muestra el diálogo de archivos. También puedes **arrastrar** un archivo `.hitonexo` a la ventana, aquí o con otro proyecto abierto.
- **Recientes** muestra los últimos 10 proyectos que abriste o guardaste (también con doble clic en el Explorador), con su nombre, ruta y fecha de modificación. Haz clic o pulsa Enter para abrir uno; con ↑ ↓ te mueves por la lista. **×** o Supr lo quitan de la lista sin borrar el archivo.
- Los archivos que ya no existen (movidos o borrados) se marcan **No encontrado**; **Limpiar no encontrados** los quita todos de una vez.
- **Archivo → Cerrar proyecto** vuelve a esta pantalla (si hay cambios sin guardar, primero pregunta).

La lista se guarda en `%APPDATA%\HitoNexo\recent.json`. Si haces doble clic en un `.hitonexo`, HitoNexo lo abre directamente sin pasar por la pantalla de inicio.

### Tableros

Un proyecto tiene varios tableros en pestañas. **+ Mapa** y **+ Hoja de ruta** añaden uno; doble clic en la pestaña lo renombra. El panel derecho muestra las propiedades de lo que tengas seleccionado y una chuleta de atajos.

### Mapa de nodos

| Acción | Cómo |
|---|---|
| Añadir nodo | **+ Nodo**, tecla `N` o doble clic en el lienzo. |
| Editar | Doble clic en el nodo para el título; el panel lateral para descripción, color, forma, tamaño y grupo. |
| Conectar | Arrastra desde el punto ● de un nodo hasta otro. Si lo sueltas en vacío, se crea un nodo nuevo ya conectado. |
| Estilo de la conexión | Haz clic en la línea: etiqueta, continua o discontinua, flechas, invertir sentido. |
| Agrupar | Selecciona nodos y pulsa **Agrupar** (Ctrl+G). Arrastrar el título del grupo mueve todos sus nodos. |
| Distribuir | **Distribuir** (Ctrl+L) ordena el mapa siguiendo las conexiones; ▾ elige la dirección. |

### Hoja de ruta

| Acción | Cómo |
|---|---|
| Fases | **+ Fase**. Las tareas se agrupan bajo su fase; ▼/▶ pliega y despliega. |
| Tareas e hitos | **+ Tarea**, **+ Hito**, o doble clic en la línea temporal para crear una tarea en esa fecha. |
| Fechas | Arrastra la barra para moverla o un extremo para cambiar solo esa fecha; ← → mueven un día (Mayús: una semana). |
| Estado | En el panel: pendiente, en curso, hecha o bloqueada; progreso, responsable y notas. |
| Dependencias | Arrastra desde el punto ● del final de una barra hasta otra, o usa «Depende de» en el panel. |
| Zoom temporal | Ctrl + rueda, **Ajustar** para ver todo el plan, **Hoy** para ir a la fecha actual. |

### Atajos comunes

| | |
|---|---|
| Nuevo · Abrir · Guardar · Guardar como | Ctrl+N · Ctrl+O · Ctrl+S · Ctrl+Mayús+S |
| Abrir un reciente (pantalla de inicio) | ↑ ↓ y Enter · Supr lo quita de la lista |
| Deshacer · Rehacer | Ctrl+Z · Ctrl+Y |
| Seleccionar todo · Duplicar · Eliminar | Ctrl+A · Ctrl+D · Supr |
| Buscar | Ctrl+F (Enter y Mayús+Enter recorren los resultados) |
| Zoom · Ajustar a la vista | Ctrl + rueda o Ctrl + `+`/`-` · Ctrl+0 |
| Exportar PNG · PDF | Ctrl+E · Ctrl+P |

Si cierras con cambios sin guardar, HitoNexo pregunta **Guardar / No guardar / Cancelar**. Mientras haya cambios pendientes guarda cada pocos segundos una copia en `%APPDATA%\HitoNexo\recovery\`; si la app se cierra de golpe, al volver a abrirla la pantalla de inicio te ofrece **Recuperar** o **Descartar** esa copia. Si cierras HitoNexo sin decidir, la copia se conserva para la próxima vez.

## Conectar un asistente de IA (MCP)

HitoNexo puede dejar que un asistente de IA trabaje sobre **el proyecto que tienes abierto**: consultar los tableros, crear hojas de ruta y mapas a partir de una descripción, añadir o editar tareas, hitos, nodos y conexiones, o pedir una distribución automática. Los cambios aparecen al momento.

![Mapa de arquitectura creado por un asistente de IA](docs/capturas/mapa-creado-por-ia.png)

1. En HitoNexo, pulsa **IA desactivada** en la barra superior y marca **Activar la API local**.
2. Pulsa **Copiar configuración**: es la configuración MCP exacta para tu instalación.
3. Pégala en tu cliente MCP. En Claude Desktop, en **Configuración → Desarrollador → Editar configuración** (`%APPDATA%\Claude\claude_desktop_config.json`), y reinicia el cliente.

Con la app instalada no necesitas Node.js: el propio `HitoNexo.exe` ejecuta el adaptador. La configuración queda así (con tus rutas):

```json
{
  "mcpServers": {
    "hitonexo": {
      "command": "C:\\Users\\TU_USUARIO\\AppData\\Local\\Programs\\HitoNexo\\HitoNexo.exe",
      "args": ["C:\\Users\\TU_USUARIO\\AppData\\Local\\Programs\\HitoNexo\\resources\\mcp\\hitonexo-mcp.js"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

**Seguridad y control**

- La API solo escucha en `127.0.0.1`, está **desactivada por defecto** y exige un **token** que puedes regenerar en cualquier momento.
- Cada lote de cambios de la IA se valida completo antes de aplicarse: fechas imposibles, referencias rotas, ciclos o cambios sobre una versión desactualizada del tablero se rechazan sin tocar nada.
- Cada lote es **un paso de deshacer** independiente de tus ediciones manuales.
- Eliminar o sustituir un tablero entero **pide tu confirmación** en la app.

Más detalles: [docs/MCP.md](docs/MCP.md) (otros clientes y herramientas disponibles) y [docs/API.md](docs/API.md) (API HTTP local).

## El formato `.hitonexo`

Un proyecto es **un único archivo JSON en UTF-8**, legible y fácil de versionar con Git:

```json
{
  "format": "hitonexo",
  "schemaVersion": 1,
  "app": { "name": "HitoNexo", "version": "0.1.0" },
  "project": { "id": "prj_lanzamiento", "name": "Lanzamiento", "createdAt": "…", "updatedAt": "…" },
  "boards": [ /* mapas de nodos ("nodemap") y hojas de ruta ("roadmap") */ ]
}
```

- Cada elemento tiene un **id estable** que no cambia al guardar, mover ni reabrir.
- El archivo lleva **versión de esquema**: una versión futura que HitoNexo no conozca se rechaza con un mensaje claro.
- Al abrir se valida todo; un archivo dañado se rechaza indicando el campo exacto y no se pierde el proyecto que tengas abierto.

Especificación completa: [docs/FORMATO.md](docs/FORMATO.md). Ejemplo: [samples/Lanzamiento.hitonexo](samples/Lanzamiento.hitonexo).

## Compilar desde el código

Necesitas [Node.js](https://nodejs.org) 20 o posterior.

```powershell
git clone https://github.com/migueljl4/hitonexo-desktop.git
cd hitonexo-desktop
npm install
npm start            # compila la interfaz y abre la app
npm test             # pruebas unitarias
npm run dist:win     # genera release/HitoNexo-Setup-<versión>.exe
```

El instalador se puede generar en Windows, Linux o macOS. Al subir una etiqueta `vX.Y.Z`, GitHub Actions compila el instalador y publica la release automáticamente.

Todos los comandos, las pruebas de extremo a extremo y el proceso de publicación están en [docs/DESARROLLO.md](docs/DESARROLLO.md).

**Tecnología**: Electron, React y TypeScript compilados con Vite, tableros dibujados en SVG y [dagre](https://github.com/dagrejs/dagre) para la distribución automática. Sin dependencias de red en tiempo de ejecución.

## Estructura del proyecto

```
electron/          Proceso principal: ventana, menús, diálogos, guardado atómico, recuperación
  apiServer.js     API local (127.0.0.1, token, desactivada por defecto)
  recent.js        Lista de proyectos recientes (recent.json)
mcp/               Adaptador MCP por stdio, sin dependencias
src/model/         Modelo puro: formato, validación, motor de operaciones y distribución
src/renderer/      Interfaz React: pantalla de inicio, mapa, hoja de ruta, panel de propiedades, exportación
samples/           Proyecto de ejemplo Lanzamiento.hitonexo
examples/          Cliente MCP de ejemplo y configuraciones listas para copiar
docs/              Formato, API, MCP, guía de desarrollo y capturas
build/             Iconos de la app y de los archivos, con sus originales SVG
scripts/           Generación del ejemplo, los iconos y el instalador
tests/             Pruebas unitarias (Vitest) y de extremo a extremo (Playwright)
```

Todas las ediciones, manuales o de la IA, pasan por el mismo motor de operaciones (`src/model/ops.ts`), que valida el lote completo antes de aplicarlo y produce un único paso de deshacer.

## Estado y hoja de ruta

HitoNexo va por la **versión 0.1.1**. Las cuatro fases previstas están terminadas (editor de mapas y hojas de ruta, archivos `.hitonexo` con recuperación, conexión con asistentes de IA, exportación e instalador) y la 0.1.1 añade la pantalla de inicio con proyectos recientes.

Limitaciones conocidas:

- El instalador **no está firmado**, por eso SmartScreen avisa la primera vez.
- No hay **actualizaciones automáticas**: para actualizar, instala la versión nueva encima.
- Solo hay instalador para **Windows**. Desde el código, `npm start` también funciona en Linux (así corren las pruebas automáticas); en macOS no se ha probado.

Ideas para próximas versiones:

- [ ] Firma de código del instalador.
- [ ] Actualizaciones automáticas.
- [ ] Paquetes para macOS y Linux.

Si encuentras un fallo o tienes una idea, abre una [incidencia](https://github.com/migueljl4/hitonexo-desktop/issues).

## Licencia

HitoNexo se distribuye bajo la [licencia MIT](LICENSE).
