# HitoNexo

Aplicación de escritorio para Windows para crear y editar hojas de ruta y mapas visuales de proyectos. Funciona sin conexión a internet.

> **Estado: fase 2 de 4.** Incluye el editor de mapas de nodos y el de hojas de ruta (línea temporal), grupos, distribución automática, búsqueda, recuperación tras un cierre inesperado y el guardado y la apertura de archivos `.hitonexo`. Consulta [Qué queda pendiente](#qué-queda-pendiente).

![Hoja de ruta del proyecto de ejemplo](tests/e2e/screenshots/3-hoja-de-ruta.png)

## Tecnología

- **Electron** (ventana de escritorio, diálogos nativos, acceso a archivos).
- **React + TypeScript** para la interfaz, compilada con **Vite**. Los tableros se dibujan en SVG.
- **dagre** para la distribución automática de los mapas.
- Sin dependencias de red: todo el código y los recursos van empaquetados.

## Ejecutar la app

Necesitas [Node.js](https://nodejs.org) 20 o posterior (probado con Node 22).

```powershell
git clone https://github.com/migueljl4/hitonexo-desktop.git
cd hitonexo-desktop
npm install
npm start
```

`npm start` compila la interfaz en `dist/renderer` y abre la ventana de HitoNexo.

Para abrir directamente un proyecto (lo mismo que hará Windows al hacer doble clic cuando el instalador asocie la extensión):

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

## Comprobaciones realizadas y cómo reproducirlas

### Automáticas

```powershell
npm test        # 21 pruebas unitarias
npm run e2e     # 29 comprobaciones con la app real (en Linux sin pantalla: xvfb-run -a npm run e2e)
```

`tests/e2e/fase1.mjs` y `tests/e2e/fase2.mjs` abren HitoNexo con Playwright, simulan los diálogos nativos y comprueban, entre otras cosas:

- **Flujo 1 de la especificación**: crear a mano una hoja de ruta (fase, dos tareas, un hito), mover una barra una semana arrastrándola, alargar otra desde su extremo, crear dependencias arrastrando y desde el panel, guardar como `Plan.hitonexo` y reabrirlo pasando la ruta a la app (lo que hace el doble clic): fechas, fases y dependencias idénticas.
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
4. `npx electron . "C:\ruta\a\Plan.hitonexo"`: la hoja de ruta aparece con las mismas fechas y la dependencia. (Tras la fase 4, bastará con hacer doble clic en el archivo.)
5. Haz un cambio, espera unos segundos y termina el proceso desde el Administrador de tareas. Al volver a abrir HitoNexo, elige **Recuperar**.

## Estructura del código

```
electron/          Proceso principal: ventana, menús, diálogos, escritura atómica, recuperación, instancia única
src/model/         Modelo puro, sin dependencias de interfaz (lo reutilizará la API local)
  types.ts         Tipos del formato
  format.ts        Lectura, validación y serialización de .hitonexo
  ops.ts           Motor de operaciones por lotes, validadas todo o nada (mapas y hojas de ruta)
  layout.ts        Distribución automática (dagre)
src/renderer/      Interfaz React
  store.ts         Estado, historial de deshacer/rehacer, revisiones, búsqueda
  files.ts         Nuevo / abrir / guardar / cerrar con cambios pendientes
  recovery.ts      Copia periódica de la sesión no guardada
  components/      Lienzo del mapa y panel de propiedades
  roadmap/         Línea temporal (geometría, dibujo SVG compartido con la exportación, vista interactiva)
samples/           Lanzamiento.hitonexo (generado con scripts/make-sample.mjs)
docs/FORMATO.md    Especificación del formato
tests/             Pruebas unitarias (Vitest) y de extremo a extremo (Playwright)
```

Todas las ediciones pasan por el mismo motor de operaciones (`src/model/ops.ts`), que valida el lote completo (fechas, referencias, ciclos) antes de aplicarlo y produce un único paso de deshacer.

## Qué queda pendiente

**Fase 3: conexión con asistentes de IA**
- API local en `127.0.0.1`, desactivada por defecto y protegida con token.
- Adaptador MCP, configuración documentada y cliente de ejemplo.
- Lotes de la IA validados (fechas, referencias y `revision` desactualizada), aplicados en vivo y deshacibles en un solo paso; confirmación en la app antes de eliminar o sustituir un tablero.

**Fase 4: exportación, importación e instalador**
- Exportación a PNG y PDF del tablero completo, incluidos los elementos fuera de la vista.
- Importación y exportación en JSON.
- Instalador de Windows con el nombre HitoNexo, acceso en el menú Inicio y asociación de la extensión `.hitonexo` para abrir con doble clic.
