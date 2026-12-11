#!/usr/bin/env node
// Adaptador MCP (Model Context Protocol) de HitoNexo, por stdio y sin dependencias.
// Traduce las herramientas MCP a la API local de la app (http://127.0.0.1:<puerto>/v1).
//
// Ejecución:
//   node mcp/hitonexo-mcp.js
//   o, sin Node instalado, con el ejecutable de HitoNexo:  ELECTRON_RUN_AS_NODE=1 HitoNexo.exe resources\mcp\hitonexo-mcp.js
//
// El puerto y el token se leen de api.json en la carpeta de datos de HitoNexo
// (%APPDATA%\HitoNexo\api.json en Windows). Se pueden forzar con HITONEXO_URL y HITONEXO_TOKEN.
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const VERSION = '0.3.0';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

// --- Conexión con la app --------------------------------------------------------------------

function configPath() {
  if (process.env.HITONEXO_CONFIG) return process.env.HITONEXO_CONFIG;
  if (process.env.HITONEXO_USER_DATA) return path.join(process.env.HITONEXO_USER_DATA, 'api.json');
  const home = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'HitoNexo', 'api.json');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'HitoNexo', 'api.json');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'HitoNexo', 'api.json');
}

function connection() {
  if (process.env.HITONEXO_URL && process.env.HITONEXO_TOKEN) return { url: process.env.HITONEXO_URL, token: process.env.HITONEXO_TOKEN, enabled: true };
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    throw new UserError(`No se encuentra la configuración de HitoNexo (${configPath()}). Abre HitoNexo y activa la API local en «IA» (barra superior).`);
  }
  if (!cfg.enabled) throw new UserError('La API local de HitoNexo está desactivada. Actívala en HitoNexo › IA › «Activar la API local».');
  return { url: cfg.url || `http://127.0.0.1:${cfg.port}`, token: process.env.HITONEXO_TOKEN || cfg.token, enabled: true };
}

class UserError extends Error {}

function request(method, route, body) {
  const { url, token } = connection();
  const u = new URL(route, url);
  const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) },
        timeout: 6 * 60 * 1000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json;
          try {
            json = JSON.parse(text);
          } catch {
            json = { raw: text };
          }
          resolve({ status: res.statusCode, body: json });
        });
      },
    );
    req.on('error', (e) =>
      reject(e.code === 'ECONNREFUSED' ? new UserError(`HitoNexo no está abierto o su API no escucha en ${url}. Abre la app y activa la API local.`) : e),
    );
    req.on('timeout', () => req.destroy(new UserError('HitoNexo no respondió a tiempo.')));
    if (data) req.write(data);
    req.end();
  });
}

// --- Herramientas -----------------------------------------------------------------------------

const DATE = { type: 'string', description: 'Fecha AAAA-MM-DD', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const COLOR = { type: 'string', description: 'Color #RRGGBB', pattern: '^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$' };
const ID = { type: 'string', description: 'Identificador estable (opcional al crear; 1-64 caracteres A-Z a-z 0-9 _ - . :). Úsalo para referenciar el elemento en el mismo lote.' };
const STATUS = { type: 'string', enum: ['todo', 'in_progress', 'done', 'blocked'] };

const OPS_DOC = `Operaciones (campo "op"):
MAPA DE NODOS: add_node {id?, label, text?, x?, y?, width?, height?, color?, shape?: rect|rounded|ellipse|diamond, groupId?} · update_node {id, ...campos} · delete_node {id} (borra sus conexiones) · add_edge {id?, from, to, label?, style?: solid|dashed, arrow?: end|both|none} · update_edge {id, ...} · delete_edge {id} · add_group {id?, label, color?, nodeIds?} · update_group {id, label?, color?} · delete_group {id} (desagrupa) · set_group {nodeIds, groupId|null} · auto_layout {direction?: LR|TB|RL|BT, nodeIds?}.
HOJA DE RUTA: add_phase {id?, name, color?, index?} · update_phase {id, name?, color?, collapsed?} · move_phase {id, index} · delete_phase {id} · add_task {id?, name, start, end, phaseId?, status?, progress?, owner?, notes?, color?} · add_milestone {id?, name, date, phaseId?, status?} · update_item {id, name?, start?, end?, date? (hitos), phaseId?, status?, progress?, owner?, notes?, color?} · move_item {id, phaseId?, index?} · delete_item {id} (borra sus dependencias) · add_dependency {id?, from, to} (from termina antes de que empiece to) · delete_dependency {id}.
AMBOS: rename_board {name}.
Las fechas son AAAA-MM-DD reales y fin >= inicio. Las referencias deben existir (pueden crearse antes en el mismo lote). Si una operación falla, no se aplica ninguna.`;

const TOOLS = [
  {
    name: 'hitonexo_get_project',
    description: 'Devuelve el proyecto abierto en HitoNexo: nombre, archivo, si tiene cambios sin guardar, tablero activo y la lista de tableros con su tipo, nombre, revisión y recuento de elementos.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => request('GET', '/v1/project'),
  },
  {
    name: 'hitonexo_get_board',
    description: 'Lee un tablero completo (mapa de nodos u hoja de ruta) con todos sus elementos, ids y su "revision" actual. Lee el tablero antes de editarlo para conocer su revisión.',
    inputSchema: { type: 'object', properties: { boardId: { type: 'string' } }, required: ['boardId'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: (a) => request('GET', `/v1/boards/${encodeURIComponent(a.boardId)}`),
  },
  {
    name: 'hitonexo_create_roadmap',
    description:
      'Crea una hoja de ruta nueva en el proyecto abierto a partir de datos estructurados y la muestra en pantalla. Todo se valida antes de crear nada; se deshace con un solo Ctrl+Z en la app. Usa ids propios para enlazar tareas con fases y dependencias.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phases: { type: 'array', items: { type: 'object', properties: { id: ID, name: { type: 'string' }, color: COLOR }, required: ['name'] } },
        items: {
          type: 'array',
          description: 'Tareas (kind "task", con start y end) e hitos (kind "milestone", con date).',
          items: {
            type: 'object',
            properties: {
              id: ID, kind: { type: 'string', enum: ['task', 'milestone'] }, name: { type: 'string' }, phaseId: { type: 'string' },
              start: DATE, end: DATE, date: DATE, status: STATUS, progress: { type: 'number', minimum: 0, maximum: 100 },
              owner: { type: 'string' }, notes: { type: 'string' }, color: COLOR,
            },
            required: ['name'],
          },
        },
        dependencies: { type: 'array', items: { type: 'object', properties: { id: ID, from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } },
        label: { type: 'string', description: 'Texto del paso de deshacer (opcional).' },
      },
      required: ['name'],
    },
    run: (a) => request('POST', '/v1/boards', { type: 'roadmap', ...a }),
  },
  {
    name: 'hitonexo_create_node_map',
    description:
      'Crea un mapa de nodos nuevo en el proyecto abierto (bloques, conexiones con flechas y etiquetas, grupos) y lo muestra en pantalla. Si los nodos no traen x/y se distribuyen automáticamente. Se deshace con un solo Ctrl+Z en la app.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: ID, label: { type: 'string' }, text: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' },
              color: COLOR, shape: { type: 'string', enum: ['rect', 'rounded', 'ellipse', 'diamond'] }, groupId: { type: 'string' },
            },
            required: ['label'],
          },
        },
        edges: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: ID, from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' }, style: { type: 'string', enum: ['solid', 'dashed'] }, arrow: { type: 'string', enum: ['end', 'both', 'none'] } },
            required: ['from', 'to'],
          },
        },
        groups: { type: 'array', items: { type: 'object', properties: { id: ID, label: { type: 'string' }, color: COLOR }, required: ['id', 'label'] } },
        layout: { description: 'true o una dirección (LR, TB, RL, BT) para distribuir; false para respetar x/y.', anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'] }] },
        label: { type: 'string', description: 'Texto del paso de deshacer (opcional).' },
      },
      required: ['name'],
    },
    run: (a) => request('POST', '/v1/boards', { type: 'nodemap', ...a }),
  },
  {
    name: 'hitonexo_apply_batch',
    description: `Aplica un lote de cambios a un tablero existente (añadir y editar tareas, hitos, nodos, conexiones…). Exige baseRevision = la "revision" leída del tablero: si el usuario lo cambió desde entonces, se rechaza con STALE_REVISION y hay que volver a leerlo. El lote se valida completo, se ve al momento en pantalla y se deshace con un solo Ctrl+Z.\n${OPS_DOC}`,
    inputSchema: {
      type: 'object',
      properties: {
        boardId: { type: 'string' },
        baseRevision: { type: 'integer' },
        label: { type: 'string', description: 'Descripción breve del lote (aparece en Deshacer).' },
        operations: { type: 'array', items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] }, minItems: 1 },
      },
      required: ['boardId', 'baseRevision', 'operations'],
    },
    run: (a) => request('POST', `/v1/boards/${encodeURIComponent(a.boardId)}/batch`, { baseRevision: a.baseRevision, label: a.label, operations: a.operations }),
  },
  {
    name: 'hitonexo_auto_layout',
    description: 'Aplica la distribución automática a un mapa de nodos (todo el mapa o solo nodeIds). Se deshace con un solo Ctrl+Z.',
    inputSchema: {
      type: 'object',
      properties: { boardId: { type: 'string' }, direction: { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'] }, nodeIds: { type: 'array', items: { type: 'string' } }, baseRevision: { type: 'integer' } },
      required: ['boardId'],
    },
    run: (a) => request('POST', `/v1/boards/${encodeURIComponent(a.boardId)}/layout`, { direction: a.direction, nodeIds: a.nodeIds, baseRevision: a.baseRevision }),
  },
  {
    name: 'hitonexo_replace_board',
    description:
      'Sustituye TODO el contenido de un tablero por datos estructurados (mismo formato que crear). El usuario debe confirmarlo en la app; si lo rechaza, devuelve USER_DECLINED. Prefiere hitonexo_apply_batch para cambios parciales.',
    inputSchema: {
      type: 'object',
      properties: {
        boardId: { type: 'string' }, baseRevision: { type: 'integer' }, name: { type: 'string' },
        phases: { type: 'array' }, items: { type: 'array' }, dependencies: { type: 'array' }, nodes: { type: 'array' }, edges: { type: 'array' }, groups: { type: 'array' },
        layout: { anyOf: [{ type: 'boolean' }, { type: 'string' }] },
      },
      required: ['boardId', 'baseRevision', 'name'],
    },
    annotations: { destructiveHint: true },
    run: (a) => {
      const { boardId, ...rest } = a;
      return request('PUT', `/v1/boards/${encodeURIComponent(boardId)}`, rest);
    },
  },
  {
    name: 'hitonexo_delete_board',
    description: 'Elimina un tablero del proyecto abierto. El usuario debe confirmarlo en la app; si lo rechaza, devuelve USER_DECLINED.',
    inputSchema: { type: 'object', properties: { boardId: { type: 'string' }, baseRevision: { type: 'integer' } }, required: ['boardId'] },
    annotations: { destructiveHint: true },
    run: (a) => request('DELETE', `/v1/boards/${encodeURIComponent(a.boardId)}`, { baseRevision: a.baseRevision }),
  },
];

function formatError(body, status) {
  const e = (body && body.error) || {};
  const lines = [`Error ${status}${e.code ? ` (${e.code})` : ''}: ${e.message || JSON.stringify(body)}`];
  if (Array.isArray(e.errors))
    for (const x of e.errors) lines.push(`- ${x.path !== undefined ? x.path : `operations[${x.index}]${x.op ? ` (${x.op})` : ''}`}: [${x.code}] ${x.message}`);
  if (e.currentRevision !== undefined) lines.push(`Revisión actual del tablero: ${e.currentRevision}.`);
  return lines.join('\n');
}

async function callTool(name, args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { content: [{ type: 'text', text: `Herramienta desconocida: ${name}` }], isError: true };
  try {
    const r = await tool.run(args || {});
    if (r.status >= 200 && r.status < 300) return { content: [{ type: 'text', text: JSON.stringify(r.body, null, 2) }], structuredContent: r.body };
    return { content: [{ type: 'text', text: formatError(r.body, r.status) }], isError: true };
  } catch (e) {
    return { content: [{ type: 'text', text: e instanceof UserError ? e.message : `Error de conexión: ${e.message}` }], isError: true };
  }
}

// --- JSON-RPC por stdio -----------------------------------------------------------------------

const INSTRUCTIONS = `HitoNexo es un editor de hojas de ruta y mapas de nodos. Estas herramientas editan el proyecto abierto en la app del usuario; los cambios se ven al momento.
Flujo recomendado: 1) hitonexo_get_project para ver los tableros. 2) Para crear, usa hitonexo_create_roadmap o hitonexo_create_node_map. 3) Para editar, lee el tablero con hitonexo_get_board y envía hitonexo_apply_batch con baseRevision = su revision. Si recibes STALE_REVISION, vuelve a leer el tablero (el usuario lo ha editado) y rehaz el lote.
Cada creación o lote es un único paso de deshacer para el usuario. Eliminar o sustituir un tablero requiere su confirmación en la app.`;

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  const reply = (result) => isRequest && send({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => isRequest && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': {
      const asked = params && params.protocolVersion;
      return reply({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'hitonexo', title: 'HitoNexo', version: VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call':
      return reply(await callTool(params && params.name, params && params.arguments));
    case 'resources/list':
      return reply({ resources: [] });
    case 'prompts/list':
      return reply({ prompts: [] });
    default:
      if (isRequest) return fail(-32601, `Método no soportado: ${method}`);
  }
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON no válido' } });
    }
    const batch = Array.isArray(msg) ? msg : [msg];
    for (const m of batch)
      handle(m).catch((e) => m.id !== undefined && send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e && e.message) } }));
  });
  rl.on('close', () => process.exit(0));
}

module.exports = { TOOLS, callTool, configPath };
