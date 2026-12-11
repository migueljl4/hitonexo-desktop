# HitoNexo

Aplicación de escritorio para Windows para crear y editar hojas de ruta y mapas visuales de proyectos. Funciona sin conexión a internet.

> **Estado: las 4 fases están terminadas.** Editor de mapas de nodos y de hojas de ruta (línea temporal), grupos, distribución automática, búsqueda, recuperación tras un cierre inesperado, archivos `.hitonexo`, conexión directa con asistentes de IA (API local + MCP), exportación a PNG/PDF/SVG/JSON, importación de JSON e instalador de Windows con la extensión `.hitonexo` asociada. Consulta [Limitaciones conocidas](#limitaciones-conocidas).

![Hoja de ruta del proyecto de ejemplo](tests/e2e/screenshots/3-hoja-de-ruta.png)

## Tecnología

- **Electron** (ventana de escritorio, diálogos nativos, acceso a archivos).
- **React + TypeScript** para la interfaz, compilada con **Vite**. Los tableros se dibujan en SVG.
- **dagre** para la distribución automática de los mapas.
- Sin dependencias de red: todo el código y los recursos van empaquetados.

## Instalar en Windows

1. Ejecuta `HitoNexo-Setup-0.1.0.exe` (lo genera `npm run dist:win` en `release/`).
2. Windows SmartScreen puede avisar de que el instalador no está firmado: pulsa **Más información → Ejecutar de todas formas**.
3. El instalador es para el usuario actual (no pide permisos de administrador) y deja elegir la carpeta. Por defecto instala en `%LOCALAPPDATA%\Programs\HitoNexo`.
4. Crea los accesos **HitoNexo** en el menú Inicio y en el escritorio, y asocia la extensión `.hitonexo`: los proyectos se abren con doble clic y muestran el icono de HitoNexo en el Explorador.
5. Se desinstala desde **Configuración → Aplicaciones → HitoNexo**; el desinstalador quita también la asociación.

Con la app instalada, **Archivo → Abrir el proyecto de ejemplo** abre `Lanzamiento.hitonexo`.

## Ejecutar desde el código

Necesitas [Node.js](https://nodejs.org) 20 o posterior (probado con Node 22).

```powershell
git clone https://github.com/migueljl4/hitonexo-desktop.git
cd hitonexo-desktop
npm install
npm start
```

`npm start` compila la interfaz en `dist/renderer` y abre la ventana de HitoNexo.

Para abrir directamente un proyecto (lo mismo que hace Windows al hacer doble clic con la app instalada):

```powershell
npx electron . "samples\Lanzamiento.hitonexo"
```

Si HitoNexo ya está abierto, el archivo se abre en la misma ventana (instancia única); si hay cambios sin guardar, primero pregunta.

### Otros comandos

| Comando | Qué hace |
|---|---|
| `npm run build` | Compila la interfaz. |
| `npm run dev` | Recompila la interfaz al guardar cambios (abre la app aparte con `npx electron .` y reiníciala para ver los cambios). |
| `npm run typecheck` | Comprueba los tipos de TypeScript. |
| `npm test` | Pruebas unitarias del formato, el motor de operaciones y la escritura atómica. |
| `npm run e2e` | Pruebas de extremo a extremo con la app real (ver más abajo). |
| `npm run ejemplo-mcp` | Cliente MCP de ejemplo contra la app abierta (ver [docs/MCP.md](docs/MCP.md)). |
| `npm run dist:win` | Genera el instalador `release/HitoNexo-Setup-<versión>.exe` (NSIS, x64). Funciona en Windows y también en Linux o macOS sin Wine (ver `scripts/build-win.cjs`). |
| (GitHub) | Al subir una etiqueta `vX.Y.Z` (con la misma versión que `package.json`), el workflow `.github/workflows/release.yml` compila el instalador en Windows y publica la release con el instalador, el ejemplo y el icono. También se puede lanzar a mano desde **Actions → Release → Run workflow**. Las notas salen de `docs/notas-version-X.Y.Z.md`. |
| `npm run make-icons` | Regenera `build/icon.ico`, `build/file.ico` y los PNG a partir de los SVG de `build/icon-src/`. |
| `npm run make-sample` | Regenera `samples/Lanzamiento.hitonexo`. |

## Proyectos y tableros

Un proyecto contiene varios tableros, en pestañas. **+ Mapa** y **+ Hoja de ruta** añaden uno; doble clic en la pestaña para renombrarlo; × para eliminarlo (se puede deshacer). El panel derecho muestra siempre las propiedades de lo seleccionado o, sin selección, del tablero.

Comunes a los dos tipos: selección múltiple (Ctrl o Mayús + clic, arrastrar en vacío para seleccionar por área, Ctrl+A), duplicar (Ctrl+D), eliminar (Supr), buscar (Ctrl+F; Enter y Mayús+Enter recorren los resultados), zoom (Ctrl + rueda, Ctrl + `+`/`-`, **Ajustar** con Ctrl+0), desplazamiento (rueda, botón central o derecho arrastrando) y deshacer/rehacer (Ctrl+Z / Ctrl+Y). Cada acción es un paso; escribir seguido en un campo cuenta como uno.

### Mapa de nodos

| Acción | Cómo |
|---|---|
| Añadir nodo | **+ Nodo**, tecla `N` o doble clic en el lienzo. |
| Editar título | Doble clic en el nodo, o en el panel lateral (también descripción, color, forma, tamaño y grupo). |
| Conectar | Arrastra desde el punto ● de un nodo hasta otro. Si lo sueltas en vacío, se crea un nodo nuevo ya conectado. |
| Etiqueta y estilo de la conexión | Haz clic en la línea: etiqueta, continua/discontinua, flechas, invertir sentido. |
| Mover | Arrastra el nodo o la selección; flechas del teclado (Mayús: pasos largos). Espacio + arrastrar desplaza el lienzo. |
| Agrupar | Selecciona nodos y pulsa **Agrupar** (Ctrl+G). Arrastrar el título del grupo mueve a todos sus nodos. Ctrl+Mayús+G desagrupa. |
| Distribución automática | **Distribuir** (Ctrl+L) ordena el mapa por capas siguiendo las conexiones; ▾ elige la dirección. Respeta los grupos y se deshace en un paso. También se puede distribuir solo la selección o un grupo desde el panel. |

### Hoja de ruta

| Acción | Cómo |
|---|---|
| Fases | **+ Fase**. Las tareas se agrupan bajo su fase; ▼/▶ pliega y despliega. En el panel: nombre, color y orden. |
| Tareas e hitos | **+ Tarea**, **+ Hito**, o doble clic en la línea temporal (crea una tarea en esa fecha y fase). |
| Ajustar fechas | Arrastra la barra para mover inicio y fin; arrastra un extremo para cambiar solo esa fecha; ← → mueven 1 día (Mayús: 1 semana). También desde el panel. |
| Estado y progreso | En el panel: pendiente, en curso, hecha o bloqueada; progreso en %, responsable y notas. |
| Dependencias | Arrastra desde el punto ● del final de una barra hasta otra, o usa «Depende de» en el panel. Una dependencia que crearía un ciclo se rechaza. Las flechas en rojo discontinuo avisan de que una tarea empieza antes de que termine su predecesora. |
| Zoom temporal | Ctrl + rueda (centrado en el puntero), − / +, **Ajustar** encuadra todo el plan, **Hoy** va a la fecha actual. |

## Archivos `.hitonexo`

- **Nuevo** (Ctrl+N), **Abrir** (Ctrl+O), **Guardar** (Ctrl+S), **Guardar como** (Ctrl+Mayús+S).
- El título de la ventana muestra el archivo y un `•` si hay cambios sin guardar.
- Al cerrar, abrir o crear otro proyecto con cambios pendientes, HitoNexo pregunta **Guardar / No guardar / Cancelar**. Cancelar deja la ventana y el trabajo tal cual.
- **Guardado atómico**: se escribe un temporal, se fuerza a disco y se renombra sobre el archivo. Si algo falla, el archivo anterior no se toca.
- **Recuperación tras un cierre inesperado**: mientras haya cambios sin guardar, HitoNexo guarda cada pocos segundos una copia de la sesión en `%APPDATA%\HitoNexo\recovery\`. Si la app se cierra de golpe (corte de luz, proceso terminado), al volver a abrirla ofrece **Recuperar** o **Descartar**. Al guardar o cerrar normalmente, la copia se borra.
- Un archivo dañado o con referencias rotas se rechaza con un mensaje que indica el campo exacto; el proyecto abierto no se pierde.
- Formato documentado en [docs/FORMATO.md](docs/FORMATO.md). Ejemplo: [samples/Lanzamiento.hitonexo](samples/Lanzamiento.hitonexo) (un mapa de nodos y una hoja de ruta).

## Exportar e importar

Menú **Exportar** de la barra (o **Archivo → Exportar tablero**):

| Formato | Qué contiene |
|---|---|
| **PNG** (Ctrl+E) | Imagen del tablero **completo** a doble resolución, aunque parte de él esté fuera de la vista o con zoom. |
| **PDF** (Ctrl+P) | Una página del tamaño del tablero completo, en vectorial (el texto se puede seleccionar). |
| **SVG** | Vectorial editable en Inkscape, Illustrator o Figma. |
| **JSON del tablero** / **JSON del proyecto** | El tablero activo o el proyecto entero en el formato `.hitonexo`. |

La exportación no depende de lo que se ve en pantalla: se dibuja de nuevo el tablero entero con su contenido real (en las hojas de ruta, todas las fases y fechas).

**Archivo → Importar JSON…** añade tableros al proyecto abierto. Acepta un proyecto `.hitonexo`, un tablero exportado o el JSON estructurado de la API (el mismo que usan los asistentes de IA). Antes de importar valida fechas y referencias; si algún id coincide con uno existente se le da uno nuevo y se actualizan sus conexiones y dependencias. La importación es un único paso de deshacer.

## Icono

El icono son tres hitos (rombos) unidos por una ruta ascendente. Los originales vectoriales están en [`build/icon-src/`](build/icon-src/): `hitonexo.svg` (aplicación) y `hitonexo-archivo.svg` (archivos `.hitonexo`), cada uno con una variante dibujada píxel a píxel para 16 px. `npm run make-icons` genera los `.ico` con los tamaños 16, 20, 24, 32, 40, 48, 64, 128 y 256 px. Se usan en la ventana y la barra de tareas, el ejecutable, el instalador y desinstalador, los accesos directos y los archivos `.hitonexo` del Explorador.

![Iconos de la aplicación y de los archivos, de 16 a 128 px](docs/iconos.png)

## Conexión con asistentes de IA

HitoNexo puede dejar que un asistente de IA lea y edite **el proyecto abierto**, en vivo:

- **API local** en `127.0.0.1`, **desactivada por defecto** y protegida con un **token**. Se activa en el botón **IA** de la barra superior. Referencia completa: [docs/API.md](docs/API.md).
- **Adaptador MCP** (`mcp/hitonexo-mcp.js`, sin dependencias) para Claude Desktop y otros clientes MCP. Configuración y herramientas: [docs/MCP.md](docs/MCP.md). El diálogo **IA** muestra la configuración exacta para copiarla.
- El asistente puede consultar el proyecto y sus tableros, crear hojas de ruta y mapas a partir de datos estructurados, añadir y editar tareas, hitos, nodos y conexiones, y pedir una distribución automática.
- Los cambios se ven al momento. Cada lote de la IA es **un paso de deshacer** (`IA: …`) independiente de las ediciones manuales.
- Cada lote se **valida completo** antes de aplicarse: fechas imposibles, fin antes de inicio, conexiones o dependencias a elementos inexistentes, ciclos, o lotes basados en una **revisión desactualizada** del tablero (`409 STALE_REVISION`) se rechazan con errores claros y no cambian nada.
- **Eliminar o sustituir un tablero completo** pide confirmación en la app.
- Para probarlo sin asistente: `npm run ejemplo-mcp` con la app abierta y la API activada.

![Mapa creado por el cliente MCP de ejemplo](tests/e2e/screenshots/9-cliente-ejemplo.png)

## Comprobaciones realizadas y cómo reproducirlas

### Automáticas

```powershell
npm test        # 26 pruebas unitarias
npm run e2e     # 56 comprobaciones con la app real (en Linux sin pantalla: xvfb-run -a npm run e2e)
```

`tests/e2e/fase1.mjs` a `fase4.mjs` abren HitoNexo con Playwright, simulan los diálogos nativos y comprueban, entre otras cosas:

- **Flujo 1 de la especificación**: crear a mano una hoja de ruta (fase, dos tareas, un hito), mover una barra una semana arrastrándola, alargar otra desde su extremo, crear dependencias arrastrando y desde el panel, guardar como `Plan.hitonexo` y reabrirlo pasando la ruta a la app (lo que hace el doble clic): fechas, fases y dependencias idénticas.
- **Flujo 2 de la especificación**: con la app abierta, un cliente MCP crea un mapa (aparece al instante); se edita un nodo a mano con doble clic; el primer Ctrl+Z deshace la edición manual y el segundo quita el mapa entero de la IA; Ctrl+Y rehace ambos.
- **Flujo 3 de la especificación**: con el mapa acercado de modo que 8 de sus 9 nodos quedan fuera de la pantalla, se exporta a PNG, PDF y SVG; el PNG (2060×1840) contiene los 9 nodos, el PDF es una página con el tablero completo y el SVG incluye el texto de todos. La hoja de ruta también se exporta completa.
- Importación y exportación JSON: ida y vuelta, ids repetidos renombrados con sus dependencias, JSON estructurado, rechazo de fechas inválidas y un solo paso de deshacer.
- API y MCP: desactivada por defecto, 401 sin token, 403 desde navegador u otro host, lotes válidos en un paso, `STALE_REVISION`, referencias inexistentes y fechas inválidas rechazadas sin cambios, distribución pedida por la IA, confirmación al eliminar (rechazada → `USER_DECLINED`) y al sustituir (aceptada y deshecha), y el cliente de ejemplo de principio a fin.
- Mapa: crear y conectar nodos, etiquetas, mover, deshacer y rehacer paso a paso, duplicar, agrupar, mover un grupo, distribución automática deshacible en un paso.
- Búsqueda en mapas y hojas de ruta.
- Cierre con cambios pendientes (Cancelar conserva todo; No guardar no toca el archivo).
- Recuperación: se mata el proceso con cambios sin guardar y, al reabrir, se ofrece y se recupera la sesión.
- Instancia única, archivo dañado, ids y posiciones estables al reabrir.

Las capturas quedan en `tests/e2e/screenshots/`.

### A mano (Windows)

1. `npm start`. Pulsa **+ Hoja de ruta**, **+ Fase**, y dos veces **+ Tarea**. Arrastra la segunda barra unos días a la derecha.
2. Arrastra desde el punto ● del final de la primera barra hasta la segunda: aparece la flecha de dependencia.
3. Ctrl+S, guarda como `Plan.hitonexo` y cierra.
4. Con la app instalada, haz doble clic en `Plan.hitonexo` en el Explorador (desde el código: `npx electron . "C:\ruta\a\Plan.hitonexo"`): la hoja de ruta aparece con las mismas fechas y la dependencia.
5. Haz un cambio, espera unos segundos y termina el proceso desde el Administrador de tareas. Al volver a abrir HitoNexo, elige **Recuperar**.
6. Pulsa **IA desactivada** y activa la API. En otra terminal: `npm run ejemplo-mcp`. El mapa «Arquitectura (IA)» aparece en la ventana. Edita un nodo a mano y pulsa Ctrl+Z varias veces: se deshacen primero tu edición y luego cada paso de la IA por separado.
7. Abre el ejemplo, acerca el zoom del mapa hasta ver un solo nodo y usa **Exportar → PNG** y **PDF**: los archivos muestran el mapa entero.

El instalador se ha generado y comprobado en Linux: el ejecutable, el instalador y el desinstalador llevan el icono con sus 9 tamaños, el paquete incluye `file.ico` y registra la asociación `.hitonexo` (`HitoNexo.Proyecto`), y la versión empaquetada se ha arrancado con el ejemplo y con el adaptador MCP desde `resources\mcp`. Falta probar la instalación en un Windows real (pasos 1 a 4 de [Instalar en Windows](#instalar-en-windows)).

## Estructura del código

```
electron/          Proceso principal: ventana, menús, diálogos, escritura atómica, recuperación, instancia única
  apiServer.js     API local (127.0.0.1, token, desactivada por defecto)
mcp/               Adaptador MCP por stdio (sin dependencias)
examples/          Cliente MCP de ejemplo y configuraciones MCP
build/             Iconos (.ico/.png) y sus originales SVG en build/icon-src/
scripts/           Ejemplo, iconos y construcción del instalador
src/model/         Modelo puro, sin dependencias de interfaz (lo reutilizará la API local)
  types.ts         Tipos del formato
  format.ts        Lectura, validación y serialización de .hitonexo
  ops.ts           Motor de operaciones por lotes, validadas todo o nada (mapas y hojas de ruta)
  layout.ts        Distribución automática (dagre)
  structured.ts    Creación de tableros a partir de datos estructurados (API)
src/renderer/      Interfaz React
  store.ts         Estado, historial de deshacer/rehacer, revisiones, búsqueda
  files.ts         Nuevo / abrir / guardar / cerrar con cambios pendientes
  recovery.ts      Copia periódica de la sesión no guardada
  apiHandler.ts    Atiende la API: valida lotes, revisiones y confirmaciones; un paso de deshacer por lote
  components/      Lienzo del mapa y panel de propiedades
  roadmap/         Línea temporal (geometría, dibujo SVG compartido con la exportación, vista interactiva)
  export/          Exportación PNG/SVG/PDF del tablero completo e importación/exportación JSON
samples/           Lanzamiento.hitonexo (generado con scripts/make-sample.mjs)
docs/              FORMATO.md (formato), API.md (API local), MCP.md (asistentes por MCP)
tests/             Pruebas unitarias (Vitest) y de extremo a extremo (Playwright)
```

Todas las ediciones pasan por el mismo motor de operaciones (`src/model/ops.ts`), que valida el lote completo (fechas, referencias, ciclos) antes de aplicarlo y produce un único paso de deshacer.

## Limitaciones conocidas

- El instalador **no está firmado** con un certificado de código, así que SmartScreen avisa la primera vez. Para distribuirlo fuera de tu equipo conviene firmarlo (electron-builder lo hace si se configura `win.certificateFile` o Azure Trusted Signing).
- No hay actualizaciones automáticas: para actualizar, instala la versión nueva encima.
