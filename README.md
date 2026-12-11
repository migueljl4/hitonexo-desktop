# HitoNexo

Aplicación de escritorio para Windows para crear y editar hojas de ruta y mapas visuales de proyectos. Funciona sin conexión a internet.

> **Estado: fase 1 de 4.** Esta versión incluye la ventana de escritorio, el editor de mapas de nodos con conexiones y el guardado y la apertura de archivos `.hitonexo`. Consulta [Qué queda pendiente](#qué-queda-pendiente).

![Mapa del proyecto de ejemplo](tests/e2e/screenshots/2-lanzamiento.png)

## Tecnología

- **Electron** (ventana de escritorio, diálogos nativos, acceso a archivos).
- **React + TypeScript** para la interfaz, compilada con **Vite**. El lienzo se dibuja en SVG.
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
| `npm test` | Pruebas unitarias del formato, las operaciones y la escritura atómica. |
| `npm run e2e` | Prueba de extremo a extremo con la app real (ver más abajo). |

## Uso del mapa de nodos

| Acción | Cómo |
|---|---|
| Añadir nodo | Botón **+ Nodo**, tecla `N` o doble clic en el lienzo. |
| Editar título | Doble clic en el nodo, o en el panel lateral. |
| Conectar | Pasa el ratón por un nodo y arrastra desde su punto (●) hasta otro nodo. Si lo sueltas en vacío, se crea un nodo nuevo ya conectado. |
| Etiqueta y estilo de la conexión | Haz clic en la línea y edítala en el panel lateral (etiqueta, continua/discontinua, flechas, invertir sentido). |
| Mover | Arrastra el nodo (o la selección). Flechas del teclado para ajustar; con Mayús, pasos más largos. |
| Selección múltiple | Ctrl o Mayús + clic, arrastrar en vacío para seleccionar por área, Ctrl+A para todo. |
| Duplicar / eliminar | Ctrl+D / Supr. Duplicar copia también las conexiones entre los nodos duplicados. |
| Zoom | Ctrl + rueda, Ctrl + `+` / `-`, botones − / +. **Ajustar** (Ctrl+0) encuadra todo el mapa. |
| Desplazar | Rueda del ratón, botón central o derecho arrastrando, o Espacio + arrastrar. |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Y (o Ctrl+Mayús+Z). Cada acción es un paso; escribir seguido en un campo cuenta como uno. |
| Tableros | Pestañas superiores: **+ Mapa** añade uno, doble clic para renombrar, × para eliminar (se puede deshacer). |
| Propiedades | El panel derecho muestra el nodo, la conexión o la selección actual: título, descripción, color, forma, posición y tamaño. |

## Archivos `.hitonexo`

- **Nuevo** (Ctrl+N), **Abrir** (Ctrl+O), **Guardar** (Ctrl+S), **Guardar como** (Ctrl+Mayús+S).
- El título de la ventana muestra el archivo y un `•` si hay cambios sin guardar.
- Al cerrar, abrir o crear otro proyecto con cambios pendientes, HitoNexo pregunta **Guardar / No guardar / Cancelar**. Cancelar deja la ventana y el trabajo tal cual.
- El guardado es **atómico**: se escribe un temporal, se fuerza a disco y se renombra sobre el archivo. Si algo falla, el archivo anterior no se toca.
- Un archivo dañado o con referencias rotas se rechaza con un mensaje que indica el campo exacto; el proyecto abierto no se pierde.
- Formato documentado en [docs/FORMATO.md](docs/FORMATO.md). Ejemplo: [samples/Lanzamiento.hitonexo](samples/Lanzamiento.hitonexo) (un mapa de nodos y una hoja de ruta).

## Comprobaciones realizadas y cómo reproducirlas

### Automáticas

```powershell
npm test        # 12 pruebas unitarias
npm run e2e     # 15 comprobaciones con la app real (en Linux sin pantalla: xvfb-run -a npm run e2e)
```

La prueba `tests/e2e/run-e2e.mjs` abre HitoNexo con Playwright, simula los diálogos nativos de guardar/abrir y comprueba:

1. La ventana se abre con el título HitoNexo.
2. Se crean nodos con el botón y con doble clic, y se edita su título.
3. Arrastrar desde el punto de un nodo hasta otro crea una conexión; se le pone una etiqueta.
4. Mover un nodo; deshacer y rehacer recorren cada paso por separado.
5. Ctrl+A y Ctrl+D duplican nodos y conexiones; se deshace en un solo paso.
6. Ctrl+S guarda como `Mi mapa.hitonexo` (añade la extensión), JSON válido y sin temporales.
7. Cerrar con cambios pendientes pregunta; **Cancelar** mantiene ventana y trabajo; **No guardar** cierra sin tocar el archivo.
8. Abrir la app pasando la ruta del archivo (lo que hace el doble clic) recupera nodos, conexión, etiqueta, posiciones e ids.
9. Con la app abierta, abrir otro `.hitonexo` lo carga en la misma ventana.
10. Guardar como conserva íntegro `Lanzamiento.hitonexo`, incluida la hoja de ruta que aún no tiene editor.
11. Un archivo con una conexión a un nodo inexistente muestra un error claro y no sustituye el proyecto abierto.

Las capturas quedan en `tests/e2e/screenshots/`.

### A mano (Windows)

1. `npm start`. Pulsa **+ Nodo**, escribe `Inicio` y Enter. Haz doble clic en otra zona, escribe `Fin` y Enter.
2. Pasa el ratón por *Inicio*, arrastra desde su punto ● hasta *Fin*. Haz clic en la flecha y escribe una etiqueta en el panel.
3. Ctrl+S, guarda como `Prueba.hitonexo`. Cierra la ventana.
4. `npx electron . "C:\ruta\a\Prueba.hitonexo"`: los nodos, la conexión y su etiqueta aparecen igual. (Tras la fase 4, bastará con hacer doble clic en el archivo.)
5. Mueve un nodo e intenta cerrar: elige **Cancelar** y comprueba que todo sigue ahí.

## Estructura del código

```
electron/          Proceso principal: ventana, menús, diálogos, escritura atómica, instancia única
  main.js
  preload.js       Puente seguro (contextIsolation) entre la interfaz y el sistema
  fileio.js        Escritura atómica y lectura de archivos
src/model/         Modelo puro, sin dependencias de interfaz (reutilizable por la futura API)
  types.ts         Tipos del formato
  format.ts        Lectura, validación y serialización de .hitonexo
  ops.ts           Operaciones validadas por lotes sobre el mapa (todo o nada)
src/renderer/      Interfaz React
  store.ts         Estado, historial de deshacer/rehacer, revisiones
  files.ts         Nuevo / abrir / guardar / cerrar con cambios pendientes
  components/      Lienzo del mapa y panel de propiedades
samples/           Lanzamiento.hitonexo (generado con scripts/make-sample.mjs)
docs/FORMATO.md    Especificación del formato
tests/             Pruebas unitarias (Vitest) y de extremo a extremo (Playwright)
```

Todas las ediciones, manuales o futuras de la IA, pasan por el mismo motor de operaciones (`src/model/ops.ts`), que valida el lote completo antes de aplicarlo y produce un único paso de deshacer.

## Qué queda pendiente

Según la especificación completa, por fases:

**Fase 2: línea temporal y resto del editor**
- Vista de hoja de ruta: fases, tareas, hitos, fechas, estados y dependencias; agrupar por fase y ajustar fechas arrastrando. (El formato ya está definido y los datos se conservan.)
- Mapa de nodos: agrupar nodos (el campo `groupId` ya existe), distribución automática y búsqueda.
- Recuperación tras un cierre inesperado (copia de seguridad periódica de la sesión sin guardar).
- Importación y exportación en JSON.

**Fase 3: conexión con asistentes de IA**
- API local en `127.0.0.1`, desactivada por defecto y protegida con token.
- Adaptador MCP, configuración documentada y cliente de ejemplo.
- Lotes de la IA validados (fechas, referencias y `revision` desactualizada), aplicados en vivo y deshacibles en un solo paso; confirmación en la app antes de eliminar o sustituir un tablero.

**Fase 4: exportación e instalador**
- Exportación a PNG y PDF del tablero completo, incluidos los elementos fuera de la vista.
- Instalador de Windows con el nombre HitoNexo, acceso en el menú Inicio y asociación de la extensión `.hitonexo` para abrir con doble clic.

Ya preparado para esas fases: instancia única con apertura de archivos por argumento (lo que usará la asociación de archivos), `revision` por tablero, ids estables y el motor de lotes validados.
