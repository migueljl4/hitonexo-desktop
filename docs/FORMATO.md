# Formato de archivo `.hitonexo` (esquema 1)

Un proyecto de HitoNexo se guarda como **un único archivo JSON en UTF-8** con la extensión `.hitonexo`. El archivo es legible y se puede versionar con Git o editar con cualquier editor de texto.

## Estructura general

```json
{
  "format": "hitonexo",
  "schemaVersion": 1,
  "app": { "name": "HitoNexo", "version": "0.1.0" },
  "project": {
    "id": "prj_lanzamiento",
    "name": "Lanzamiento",
    "createdAt": "2026-12-11T09:00:00.000Z",
    "updatedAt": "2026-12-11T09:00:00.000Z"
  },
  "boards": [ /* tableros: mapas de nodos u hojas de ruta */ ]
}
```

| Campo | Obligatorio | Descripción |
|---|---|---|
| `format` | sí | Siempre `"hitonexo"`. |
| `schemaVersion` | sí | Entero. Esta especificación describe la versión `1`. HitoNexo rechaza con un mensaje claro los archivos con una versión mayor que la que conoce. |
| `app` | no | Aplicación y versión que escribió el archivo. Informativo. |
| `project` | sí | Metadatos del proyecto. `id` es estable; `createdAt` y `updatedAt` son fechas ISO 8601. |
| `boards` | sí | Lista ordenada de tableros (el orden es el de las pestañas). |

## Identificadores

Todos los proyectos, tableros, nodos, conexiones, grupos, fases, tareas, hitos y dependencias tienen un `id`:

- Formato: 1 a 64 caracteres de `A-Z a-z 0-9 _ . : -`.
- Los genera HitoNexo como prefijo + 12 caracteres aleatorios (`nod_k3j9x0a1b2c3`). Prefijos: `prj`, `brd`, `nod`, `edg`, `grp`, `phs`, `tsk`, `mil`, `dep`.
- **Son estables**: no cambian al guardar, mover, renombrar ni reabrir. Las referencias (`from`, `to`, `groupId`, `phaseId`) usan siempre el `id`.
- Deben ser **únicos en todo el archivo**. Un id duplicado hace que el archivo se rechace.

## Tablero `nodemap` (mapa de nodos)

```json
{
  "id": "brd_mapa_lanzamiento",
  "type": "nodemap",
  "name": "Mapa del lanzamiento",
  "revision": 1,
  "nodes": [
    { "id": "nod_producto", "label": "Producto", "text": "Versión estable y probada",
      "x": 60, "y": 40, "width": 190, "height": 76,
      "color": "#5ec8d8", "shape": "rounded", "groupId": null }
  ],
  "edges": [
    { "id": "edg_prod_obj", "from": "nod_producto", "to": "nod_objetivo",
      "label": "bloquea", "style": "solid", "arrow": "end" }
  ],
  "groups": []
}
```

**Nodo**

| Campo | Tipo | Por defecto | Notas |
|---|---|---|---|
| `id` | id | — | Obligatorio. |
| `label` | texto | `""` | Título visible. |
| `text` | texto | `""` | Descripción breve bajo el título. |
| `x`, `y` | número | — | Obligatorios. Esquina superior izquierda en coordenadas del lienzo (px a zoom 100 %). |
| `width`, `height` | número | 180 × 72 | Mínimo 40 × 30. |
| `color` | `#RRGGBB` | `#e8c547` | Color del borde. |
| `shape` | `rect` \| `rounded` \| `ellipse` \| `diamond` | `rounded` | |
| `groupId` | id \| `null` | `null` | Grupo al que pertenece. El rectángulo del grupo se calcula a partir de sus nodos. |

**Conexión (`edges`)**

| Campo | Tipo | Por defecto | Notas |
|---|---|---|---|
| `id` | id | — | Obligatorio. |
| `from`, `to` | id de nodo | — | Obligatorios. Deben existir en el mismo tablero. |
| `label` | texto | `""` | Etiqueta en el centro de la línea. |
| `style` | `solid` \| `dashed` | `solid` | |
| `arrow` | `end` \| `both` \| `none` | `end` | Dónde se dibujan las flechas. |

**Grupo (`groups`)**: `{ "id", "label", "color" }`.

## Tablero `roadmap` (hoja de ruta)

Las fases se muestran en el orden de `phases`; dentro de cada fase, las tareas siguen el orden de `items`. Una fase con `"collapsed": true` aparece plegada.

```json
{
  "id": "brd_hoja_ruta", "type": "roadmap", "name": "Hoja de ruta", "revision": 1,
  "phases": [ { "id": "phs_beta", "name": "Beta", "color": "#e8c547" } ],
  "items": [
    { "id": "tsk_feedback", "kind": "task", "phaseId": "phs_beta", "name": "Recoger feedback",
      "start": "2027-02-01", "end": "2027-02-19", "status": "todo", "progress": 0,
      "owner": "Soporte", "notes": "" },
    { "id": "mil_beta", "kind": "milestone", "phaseId": "phs_beta", "name": "Beta privada abierta",
      "start": "2027-02-01", "end": "2027-02-01", "status": "todo", "progress": 0, "owner": "", "notes": "" }
  ],
  "dependencies": [
    { "id": "dep_beta_feedback", "from": "mil_beta", "to": "tsk_feedback", "type": "finish_to_start" }
  ]
}
```

- Fechas en formato de calendario `YYYY-MM-DD`; deben existir (`2027-02-29` no es válida) y `end` ≥ `start`. Un hito (`milestone`) tiene `start` = `end`.
- `status`: `todo`, `in_progress`, `done` o `blocked`. `progress`: 0 a 100.
- `dependencies`: `from` debe terminar antes de que empiece `to`. Ambos deben existir.

## `revision`

Cada tablero tiene un entero `revision` que HitoNexo incrementa con cada cambio (también al deshacer o rehacer). Servirá a la API local para detectar cambios basados en una versión desactualizada del tablero.

## Validación al abrir

Si el archivo no es JSON, no tiene `format: "hitonexo"`, tiene ids duplicados o no válidos, conexiones o dependencias que apuntan a elementos inexistentes, o fechas imposibles, HitoNexo muestra un error que indica el campo exacto (por ejemplo `boards[0].edges[3]: "to" apunta a un nodo inexistente`) y no reemplaza el proyecto abierto. Los campos opcionales que faltan reciben su valor por defecto.

## Guardado seguro

HitoNexo escribe primero un archivo temporal en la misma carpeta, lo fuerza a disco y lo renombra sobre el destino. Si el guardado falla a mitad (disco lleno, corte, permisos), el archivo anterior queda intacto.

## Ejemplo completo

[`samples/Lanzamiento.hitonexo`](../samples/Lanzamiento.hitonexo) contiene un mapa de nodos y una hoja de ruta.
