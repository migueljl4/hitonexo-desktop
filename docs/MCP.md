# Conectar un asistente de IA por MCP

HitoNexo incluye un adaptador [MCP](https://modelcontextprotocol.io) (`mcp/hitonexo-mcp.js`) que funciona por stdio y no necesita dependencias. Traduce las herramientas MCP a la [API local](API.md) de la app.

## 1. Activa la API en HitoNexo

Abre HitoNexo, pulsa **IA desactivada** en la barra superior y marca **Activar la API local**. El diálogo muestra la configuración MCP exacta para tu instalación, con un botón **Copiar configuración**.

## 2. Añade HitoNexo a tu cliente MCP

### Con la app instalada (no hace falta Node.js)

El propio ejecutable de HitoNexo puede ejecutar el adaptador con `ELECTRON_RUN_AS_NODE=1`. Para Claude Desktop, edita `%APPDATA%\Claude\claude_desktop_config.json` (Configuración › Desarrollador › Editar configuración):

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

Sustituye las rutas por las que muestra el diálogo **IA** de HitoNexo (dependen de dónde lo instalaste). Reinicia el cliente MCP.

### Desde el código fuente (con Node.js)

```json
{
  "mcpServers": {
    "hitonexo": { "command": "node", "args": ["C:\\ruta\\a\\hitonexo-desktop\\mcp\\hitonexo-mcp.js"] }
  }
}
```

Ejemplos listos en [`examples/claude_desktop_config.json`](../examples/claude_desktop_config.json) y [`examples/mcp-config-node.json`](../examples/mcp-config-node.json). Otros clientes MCP (Claude Code, Cursor, VS Code…) usan el mismo `command`/`args`/`env`; por ejemplo, con Claude Code:

```powershell
claude mcp add hitonexo -- node C:\ruta\a\hitonexo-desktop\mcp\hitonexo-mcp.js
```

### Cómo encuentra la app

El adaptador lee el puerto y el token de `api.json` en la carpeta de datos de HitoNexo (`%APPDATA%\HitoNexo\api.json`) en cada llamada, así que sigue funcionando si regeneras el token o cambias el puerto. Para forzar otros valores: variables `HITONEXO_URL` y `HITONEXO_TOKEN` (o `HITONEXO_CONFIG` con la ruta de otro `api.json`).

## 3. Herramientas

| Herramienta | Qué hace |
|---|---|
| `hitonexo_get_project` | Proyecto abierto y lista de tableros con su `revision`. |
| `hitonexo_get_board` | Un tablero completo con ids y `revision`. |
| `hitonexo_create_roadmap` | Crea una hoja de ruta (fases, tareas, hitos, dependencias) y la muestra. |
| `hitonexo_create_node_map` | Crea un mapa de nodos (nodos, conexiones con etiquetas, grupos) con distribución automática. |
| `hitonexo_apply_batch` | Añade y edita tareas, hitos, nodos, conexiones… en un tablero existente. Exige `baseRevision`. |
| `hitonexo_auto_layout` | Distribución automática de un mapa. |
| `hitonexo_replace_board` | Sustituye un tablero entero (pide confirmación al usuario en la app). |
| `hitonexo_delete_board` | Elimina un tablero (pide confirmación al usuario en la app). |

Cada creación o lote es **un paso de deshacer** en la app (`IA: …`). Los errores llegan como resultado de herramienta con `isError: true` y un texto que lista cada problema, por ejemplo:

```
Error 422 (VALIDATION_FAILED): El tablero no se ha creado: corrige los errores y repite la petición.
- items[0]: [INVALID_DATE] "start" no es una fecha válida ("2027-02-30"). Usa el formato AAAA-MM-DD con una fecha que exista.
- dependencies[0]: [UNKNOWN_REFERENCE] La dependencia apunta a un elemento inexistente ("nada").
```

```
Error 409 (STALE_REVISION): El tablero «Mapa» ha cambiado desde la revisión 4 (ahora es la 6). Vuelve a leerlo y repite el lote sobre la versión actual.
```

## 4. Probar sin asistente: cliente de ejemplo

[`examples/cliente-mcp-ejemplo.mjs`](../examples/cliente-mcp-ejemplo.mjs) habla con el adaptador igual que lo haría un asistente: se conecta, lista las herramientas, crea un mapa «Arquitectura (IA)», le añade un nodo con un lote y pide una distribución automática.

```powershell
# Con HitoNexo abierto y la API activada:
node examples\cliente-mcp-ejemplo.mjs            # crea el mapa en la ventana abierta
node examples\cliente-mcp-ejemplo.mjs --errores  # además, muestra errores de revisión, referencia y fecha
```

Después, en HitoNexo, Ctrl+Z deshace la distribución, luego el lote y luego la creación del mapa, cada uno por separado.

## Ejemplos de peticiones a un asistente

- «Lee el proyecto de HitoNexo y crea una hoja de ruta para lanzar la versión 2 en tres fases, con hitos de beta y lanzamiento.»
- «En el mapa “Arquitectura”, añade un nodo “Base de datos” conectado a la API y distribuye el mapa de arriba abajo.»
- «Retrasa una semana todas las tareas de la fase Beta y marca como hecha “Cerrar alcance”.»
