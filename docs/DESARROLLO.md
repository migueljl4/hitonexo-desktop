# Desarrollo

Guía para compilar HitoNexo, ejecutar las pruebas y publicar una versión. Para usar la aplicación, consulta el [README](../README.md).

## Requisitos

- [Node.js](https://nodejs.org) 20 o posterior (probado con Node 22).
- Windows, Linux o macOS. El instalador de Windows se puede generar desde cualquiera de los tres, sin Wine.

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

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Compila la interfaz y abre la app. |
| `npm run build` | Compila la interfaz. |
| `npm run dev` | Recompila la interfaz al guardar cambios (abre la app aparte con `npx electron .` y reiníciala para ver los cambios). |
| `npm run typecheck` | Comprueba los tipos de TypeScript. |
| `npm test` | Pruebas unitarias del formato, el motor de operaciones y la escritura atómica. |
| `npm run e2e` | Pruebas de extremo a extremo con la app real (ver más abajo). |
| `npm run ejemplo-mcp` | Cliente MCP de ejemplo contra la app abierta (ver [MCP.md](MCP.md)). |
| `npm run dist:win` | Genera el instalador `release/HitoNexo-Setup-<versión>.exe` (NSIS, x64). Funciona en Windows y también en Linux o macOS sin Wine (ver `scripts/build-win.cjs`). |
| `npm run make-icons` | Regenera `build/icon.ico`, `build/file.ico` y los PNG a partir de los SVG de `build/icon-src/`. |
| `npm run make-sample` | Regenera `samples/Lanzamiento.hitonexo`. |

## Publicar una versión

1. Sube la versión en `package.json` (por ejemplo `0.2.0`) y escribe las notas en `docs/notas-version-0.2.0.md`.
2. Crea y sube la etiqueta `v0.2.0` (debe coincidir con la versión de `package.json`).
3. El workflow [`.github/workflows/release.yml`](../.github/workflows/release.yml) compila el instalador en Windows y publica la release con el instalador, el proyecto de ejemplo y el icono.

También se puede lanzar a mano desde **Actions → Release → Run workflow**.

## Pruebas automáticas

```powershell
npm test        # pruebas unitarias (Vitest)
npm run e2e     # comprobaciones con la app real (en Linux sin pantalla: xvfb-run -a npm run e2e)
```

`tests/e2e/fase1.mjs` a `fase5.mjs` abren HitoNexo con Playwright, simulan los diálogos nativos y comprueban, entre otras cosas:

- **Hoja de ruta hecha a mano**: fase, dos tareas y un hito; mover una barra una semana arrastrándola, alargar otra desde su extremo, crear dependencias arrastrando y desde el panel, guardar como `Plan.hitonexo` y reabrirlo pasando la ruta a la app (lo que hace el doble clic): fechas, fases y dependencias idénticas.
- **Asistente de IA en vivo**: con la app abierta, un cliente MCP crea un mapa (aparece al instante); se edita un nodo a mano con doble clic; el primer Ctrl+Z deshace la edición manual y el segundo quita el mapa entero de la IA; Ctrl+Y rehace ambos.
- **Exportación completa**: con el mapa acercado de modo que 8 de sus 9 nodos quedan fuera de la pantalla, se exporta a PNG, PDF y SVG; los tres contienen el tablero entero. La hoja de ruta también se exporta completa.
- Importación y exportación JSON: ida y vuelta, ids repetidos renombrados con sus dependencias, JSON estructurado, rechazo de fechas inválidas y un solo paso de deshacer.
- API y MCP: desactivada por defecto, 401 sin token, 403 desde navegador u otro host, lotes válidos en un paso, `STALE_REVISION`, referencias inexistentes y fechas inválidas rechazadas sin cambios, distribución pedida por la IA, confirmación al eliminar y al sustituir, y el cliente de ejemplo de principio a fin.
- Mapa: crear y conectar nodos, etiquetas, mover, deshacer y rehacer paso a paso, duplicar, agrupar, mover un grupo, distribución automática deshacible en un paso.
- **Pantalla de inicio**: arranque sin proyecto, crear vacío y desde el ejemplo, abrir con el diálogo, recientes que se actualizan al abrir, guardar y con doble clic, persisten al reiniciar, abrir con ↓ y Enter, quitar con × y Supr, archivos borrados marcados y limpiados, arrastrar un `.hitonexo` (y rechazo de otros archivos), cerrar el proyecto para volver al inicio y recuperar o descartar la sesión desde el inicio.
- Búsqueda, cierre con cambios pendientes, recuperación tras matar el proceso, instancia única, archivo dañado, ids y posiciones estables al reabrir.

Las capturas que generan las pruebas quedan en `tests/e2e/screenshots/` (no se versionan). Las capturas del README están en [`docs/capturas/`](capturas/).

## Pruebas a mano (Windows)

1. `npm start`. Aparece la pantalla de inicio: pulsa **Nuevo proyecto**, luego **+ Hoja de ruta**, **+ Fase**, y dos veces **+ Tarea**. Arrastra la segunda barra unos días a la derecha.
2. Arrastra desde el punto ● del final de la primera barra hasta la segunda: aparece la flecha de dependencia.
3. Ctrl+S, guarda como `Plan.hitonexo` y cierra. Al volver a abrir con `npm start`, `Plan.hitonexo` aparece en **Recientes**; arrástralo desde el Explorador a la ventana o pulsa Enter sobre él para abrirlo.
4. Con la app instalada, haz doble clic en `Plan.hitonexo` en el Explorador (desde el código: `npx electron . "C:\ruta\a\Plan.hitonexo"`): la hoja de ruta aparece con las mismas fechas y la dependencia.
5. Haz un cambio, espera unos segundos y termina el proceso desde el Administrador de tareas. Al volver a abrir HitoNexo, la pantalla de inicio ofrece **Recuperar**.
6. Pulsa **IA desactivada** y activa la API. En otra terminal: `npm run ejemplo-mcp`. El mapa «Arquitectura (IA)» aparece en la ventana. Edita un nodo a mano y pulsa Ctrl+Z varias veces: se deshacen primero tu edición y luego cada paso de la IA por separado.
7. Abre el ejemplo, acerca el zoom del mapa hasta ver un solo nodo y usa **Exportar → PNG** y **PDF**: los archivos muestran el mapa entero.

## Icono

El icono son tres hitos (rombos) unidos por una ruta ascendente. Los originales vectoriales están en [`build/icon-src/`](../build/icon-src/): `hitonexo.svg` (aplicación) y `hitonexo-archivo.svg` (archivos `.hitonexo`), cada uno con una variante dibujada píxel a píxel para 16 px. `npm run make-icons` genera los `.ico` con los tamaños 16, 20, 24, 32, 40, 48, 64, 128 y 256 px.

![Iconos de la aplicación y de los archivos, de 16 a 128 px](iconos.png)
