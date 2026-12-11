# API local de HitoNexo

HitoNexo puede exponer una API HTTP en el propio equipo para que un asistente de IA (directamente o a través del [adaptador MCP](MCP.md)) lea y edite **el proyecto abierto**. Los cambios aparecen al momento en la ventana, sin copiar y pegar JSON ni importar archivos, y el usuario puede seguir editando a mano.

## Activarla

1. Abre HitoNexo y pulsa **IA desactivada** en la barra superior (o menú **Ver › Asistentes de IA**).
2. Marca **Activar la API local**. El indicador pasa a **IA conectable** y muestra la dirección, por defecto `http://127.0.0.1:47821`.
3. El token se genera automáticamente. Puedes verlo, copiarlo o regenerarlo (los clientes conectados tendrán que usar el nuevo).

La configuración se guarda en `%APPDATA%\HitoNexo\api.json` (puerto, token y si está activada). El adaptador MCP lee ese archivo, así que no hace falta copiar el token a mano. No compartas ese archivo.

## Seguridad

- **Desactivada por defecto.** Mientras no se active, no se abre ningún puerto.
- Escucha **solo en 127.0.0.1**: no es accesible desde otros equipos.
- Todas las rutas salvo `/v1/health` exigen `Authorization: Bearer <token>` (comparación en tiempo constante).
- Se rechazan las peticiones que traen cabecera `Origin` (páginas web) o un `Host` distinto de `127.0.0.1:<puerto>` / `localhost:<puerto>` (protección frente a DNS rebinding).
- Cuerpos de 5 MB como máximo; lotes de 2000 operaciones como máximo.
- **Eliminar o sustituir un tablero completo** muestra una confirmación en la app. Si el usuario la rechaza, la API responde `403 USER_DECLINED`.

## Cómo se aplican los cambios

- Cada petición que modifica (crear tablero, lote, distribución, sustituir, eliminar) se **valida entera antes de aplicarse**. Si algo falla, no se cambia nada y la respuesta enumera todos los errores.
- Cada una se aplica como **un único paso de deshacer** con la etiqueta `IA: …`. El usuario puede deshacer cada lote de la IA con un solo Ctrl+Z, intercalado con sus propias ediciones.
- Si HitoNexo está en la pantalla de inicio, las lecturas devuelven el proyecto nuevo y vacío que hay detrás, y el primer cambio de la IA lo abre en pantalla. Si hay una sesión por recuperar, los cambios se rechazan con `409 NO_PROJECT` hasta que el usuario decida.
- Cada tablero tiene una `revision` que sube con cada cambio (también con los del usuario y al deshacer). Los lotes exigen `baseRevision`: si el tablero cambió desde que la IA lo leyó, la API responde `409 STALE_REVISION` con la revisión actual, y la IA debe volver a leerlo.
- Si el usuario está arrastrando algo en ese momento, la API espera a que suelte (hasta 10 s).

## Rutas

| Método y ruta | Qué hace |
|---|---|
| `GET /v1/health` | Comprueba que la API responde (sin token). |
| `GET /v1/project` | Proyecto abierto: nombre, archivo, `dirty`, tablero activo y resumen de tableros (`id`, `type`, `name`, `revision`, recuentos). |
| `GET /v1/schema` | Lista de operaciones, estados, formas y direcciones válidas. |
| `GET /v1/boards/{id}` | Tablero completo, en el mismo formato que el archivo ([FORMATO.md](FORMATO.md)). |
| `POST /v1/boards` | Crea un tablero a partir de datos estructurados (ver abajo) y lo muestra. `201` con `board` y `created` (ids). |
| `POST /v1/boards/{id}/batch` | Aplica un lote: `{ "baseRevision": 3, "label": "texto opcional", "operations": [ … ] }`. |
| `POST /v1/boards/{id}/layout` | Distribución automática de un mapa: `{ "direction": "LR", "nodeIds": [opcional], "baseRevision": opcional }`. |
| `PUT /v1/boards/{id}` | Sustituye todo el contenido (mismo formato que crear + `baseRevision`). Pide confirmación. |
| `DELETE /v1/boards/{id}` | Elimina el tablero (`{ "baseRevision": opcional }`). Pide confirmación. |

### Crear una hoja de ruta

```json
POST /v1/boards
{
  "type": "roadmap",
  "name": "Plan de verano",
  "phases": [ { "id": "f1", "name": "Diseño" }, { "id": "f2", "name": "Entrega", "color": "#e98a5b" } ],
  "items": [
    { "id": "t1", "name": "Bocetos", "start": "2027-06-01", "end": "2027-06-11", "phaseId": "f1" },
    { "id": "t2", "name": "Maquetas", "start": "2027-06-14", "end": "2027-06-25", "phaseId": "f1", "status": "in_progress", "progress": 30, "owner": "Ana" },
    { "id": "m1", "kind": "milestone", "name": "Aprobación", "date": "2027-06-28", "phaseId": "f2" }
  ],
  "dependencies": [ { "from": "t1", "to": "t2" }, { "from": "t2", "to": "m1" } ]
}
```

También se aceptan `tasks` y `milestones` como listas separadas. Los `id` son opcionales; si se dan, se conservan (útil para referenciarlos en la misma petición).

### Crear un mapa de nodos

```json
POST /v1/boards
{
  "type": "nodemap",
  "name": "Arquitectura",
  "groups": [ { "id": "g1", "label": "Cliente", "color": "#5ec8d8" } ],
  "nodes": [
    { "id": "app", "label": "App", "text": "Electron", "groupId": "g1" },
    { "id": "api", "label": "API", "shape": "ellipse" }
  ],
  "edges": [ { "from": "app", "to": "api", "label": "HTTP", "style": "dashed" } ],
  "layout": "LR"
}
```

Si algún nodo no trae `x`/`y`, el mapa se distribuye automáticamente. `layout`: `true`, `false` o una dirección (`LR`, `TB`, `RL`, `BT`).

### Operaciones de un lote

| Tablero | Operación | Campos |
|---|---|---|
| Mapa | `add_node` | `id?`, `label`, `text?`, `x?`, `y?`, `width?`, `height?`, `color?`, `shape?`, `groupId?` (sin `x`/`y` se coloca en una columna libre) |
| | `update_node` | `id` + cualquier campo anterior |
| | `delete_node` | `id` (borra también sus conexiones) |
| | `add_edge` / `update_edge` | `id?`, `from`, `to`, `label?`, `style?` (`solid`/`dashed`), `arrow?` (`end`/`both`/`none`) |
| | `delete_edge` | `id` |
| | `add_group` / `update_group` | `id?`, `label`, `color?`, `nodeIds?` |
| | `delete_group` | `id` (los nodos quedan sin grupo) |
| | `set_group` | `nodeIds`, `groupId` (o `null`) |
| | `auto_layout` | `direction?`, `nodeIds?` |
| Hoja de ruta | `add_phase` / `update_phase` | `id?`, `name`, `color?`, `index?` / `collapsed?` |
| | `move_phase` / `delete_phase` | `id`, `index` / `id` (sus tareas pasan a «sin fase») |
| | `add_task` | `id?`, `name`, `start`, `end`, `phaseId?`, `status?`, `progress?`, `owner?`, `notes?`, `color?` |
| | `add_milestone` | `id?`, `name`, `date`, `phaseId?`, `status?` |
| | `update_item` | `id` + campos; `start`/`end` en tareas, `date` en hitos |
| | `move_item` | `id`, `phaseId?`, `index?` (posición dentro de la fase) |
| | `delete_item` | `id` (borra también sus dependencias) |
| | `add_dependency` / `delete_dependency` | `id?`, `from`, `to` / `id` |
| Ambos | `rename_board` | `name` |

Las operaciones se aplican en orden; una operación puede referirse a elementos creados antes en el mismo lote.

## Errores

Todas las respuestas de error tienen la forma:

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "El lote no se ha aplicado (2 errores). No se ha cambiado nada.",
  "errors": [
    { "index": 1, "op": "add_edge", "code": "UNKNOWN_REFERENCE", "message": "La conexión apunta a un nodo inexistente (\"fantasma\")." },
    { "index": 3, "op": "add_task", "code": "INVALID_DATE", "message": "\"start\" no es una fecha válida (\"2027-02-30\"). Usa el formato AAAA-MM-DD con una fecha que exista." }
  ] } }
```

| HTTP | `code` | Cuándo |
|---|---|---|
| 400 | `INVALID_JSON`, `INVALID_INPUT`, `MISSING_BASE_REVISION` | Cuerpo mal formado o falta `baseRevision`. |
| 401 | `UNAUTHORIZED` | Falta el token o no es válido. |
| 403 | `FORBIDDEN_ORIGIN`, `FORBIDDEN_HOST`, `USER_DECLINED` | Petición desde un navegador u otro host; el usuario rechazó la confirmación. |
| 404 | `BOARD_NOT_FOUND`, `NOT_FOUND` | Tablero o ruta inexistente. |
| 409 | `STALE_REVISION`, `BUSY`, `LAST_BOARD`, `NO_PROJECT` | Revisión desactualizada (incluye `currentRevision`); usuario arrastrando; no se puede borrar el único tablero; la app está en la pantalla de inicio con una sesión pendiente de recuperar. |
| 422 | `VALIDATION_FAILED`, `WRONG_BOARD_TYPE` | El lote o los datos no son válidos; `errors` detalla cada problema con `index`/`path`, `code` y `message`. |
| 503 | `APP_UNAVAILABLE` | La ventana aún no está lista o no respondió. |

Códigos de cada error de validación: `INVALID_DATE`, `UNKNOWN_REFERENCE`, `DUPLICATE_ID`, `DEPENDENCY_CYCLE`, `INVALID_FIELD`, `UNKNOWN_OP`, `WRONG_BOARD_TYPE`, `INVALID_INPUT`.

## Probar desde PowerShell

```powershell
$cfg = Get-Content "$env:APPDATA\HitoNexo\api.json" | ConvertFrom-Json
$h = @{ Authorization = "Bearer $($cfg.token)" }
Invoke-RestMethod "$($cfg.url)/v1/project" -Headers $h
$body = @{ type = 'nodemap'; name = 'Prueba'; nodes = @(@{ id = 'a'; label = 'Hola' }, @{ id = 'b'; label = 'Mundo' }); edges = @(@{ from = 'a'; to = 'b' }) } | ConvertTo-Json -Depth 5
Invoke-RestMethod "$($cfg.url)/v1/boards" -Method Post -Headers $h -ContentType 'application/json' -Body $body
```
