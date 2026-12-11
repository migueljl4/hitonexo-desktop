#!/usr/bin/env node
// Cliente MCP de ejemplo: hace lo mismo que haría un asistente de IA conectado por MCP.
// Arranca el adaptador de HitoNexo por stdio, crea un mapa de nodos en el proyecto abierto,
// añade un nodo con un lote validado y pide una distribución automática.
//
// Requisitos: HitoNexo abierto con la API local activada (botón «IA» de la barra superior).
// Uso:  node examples/cliente-mcp-ejemplo.mjs
//       node examples/cliente-mcp-ejemplo.mjs --errores   (además, muestra los errores de validación)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import readline from 'node:readline';

const here = dirname(fileURLToPath(import.meta.url));
const adapter = process.env.HITONEXO_MCP_SCRIPT || join(here, '..', 'mcp', 'hitonexo-mcp.js');
const child = spawn(process.execPath, [adapter], { stdio: ['pipe', 'pipe', 'inherit'], env: process.env });
const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
let seq = 0;
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const rpc = (method, params) =>
  new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
const call = async (name, args) => {
  const r = await rpc('tools/call', { name, arguments: args });
  const text = r.result.content[0].text;
  if (r.result.isError) throw Object.assign(new Error(text), { mcp: r.result });
  return JSON.parse(text);
};

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cliente-ejemplo', version: '1.0' } });
console.log(`Conectado a ${init.result.serverInfo.title} ${init.result.serverInfo.version} (MCP ${init.result.protocolVersion})`);
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
const tools = await rpc('tools/list', {});
console.log(`Herramientas: ${tools.result.tools.map((t) => t.name).join(', ')}`);

try {
  const project = await call('hitonexo_get_project', {});
  console.log(`Proyecto abierto: «${project.project.name}» con ${project.boards.length} tableros`);

  const created = await call('hitonexo_create_node_map', {
    name: 'Arquitectura (IA)',
    label: 'crear mapa de arquitectura',
    groups: [{ id: 'g_cliente', label: 'Cliente', color: '#5ec8d8' }],
    nodes: [
      { id: 'app', label: 'App de escritorio', text: 'Electron + React', groupId: 'g_cliente', color: '#5ec8d8' },
      { id: 'editor', label: 'Editor visual', text: 'Mapas y hojas de ruta', groupId: 'g_cliente', color: '#5ec8d8' },
      { id: 'api', label: 'API local', text: '127.0.0.1 + token', color: '#e8c547' },
      { id: 'mcp', label: 'Adaptador MCP', text: 'stdio', color: '#e8c547' },
      { id: 'ia', label: 'Asistente de IA', shape: 'ellipse', color: '#b58cf0' },
      { id: 'disco', label: 'Archivo .hitonexo', text: 'JSON con esquema', shape: 'rect', color: '#8fd16a' },
    ],
    edges: [
      { from: 'ia', to: 'mcp', label: 'herramientas' },
      { from: 'mcp', to: 'api', label: 'HTTP' },
      { from: 'api', to: 'app', label: 'lotes validados' },
      { from: 'app', to: 'editor' },
      { from: 'editor', to: 'disco', label: 'guardado atómico', style: 'dashed' },
    ],
    layout: 'LR',
  });
  console.log(`Mapa creado: ${created.board.id} (revisión ${created.board.revision}, ${created.board.counts.nodes} nodos)`);

  const board = (await call('hitonexo_get_board', { boardId: created.board.id })).board;
  const batch = await call('hitonexo_apply_batch', {
    boardId: board.id,
    baseRevision: board.revision,
    label: 'añadir copia de recuperación',
    operations: [
      { op: 'add_node', id: 'recuperacion', label: 'Copia de recuperación', text: '%APPDATA%\\HitoNexo', color: '#8fd16a', shape: 'rect' },
      { op: 'add_edge', from: 'editor', to: 'recuperacion', label: 'cada 1,5 s', style: 'dashed' },
      { op: 'update_node', id: 'ia', text: 'Claude u otro cliente MCP' },
    ],
  });
  console.log(`Lote aplicado: revisión ${batch.revision}, creados ${batch.created.join(', ')}`);

  const laid = await call('hitonexo_auto_layout', { boardId: board.id, direction: 'LR' });
  console.log(`Distribución automática aplicada: revisión ${laid.revision}`);

  if (process.argv.includes('--errores')) {
    console.log('\nErrores de validación (no se aplica nada):');
    for (const [what, args] of [
      ['revisión desactualizada', { boardId: board.id, baseRevision: board.revision, operations: [{ op: 'update_node', id: 'api', label: 'X' }] }],
      ['conexión a un nodo inexistente', { boardId: board.id, baseRevision: laid.revision, operations: [{ op: 'add_edge', from: 'api', to: 'no-existe' }] }],
    ]) {
      try {
        await call('hitonexo_apply_batch', args);
      } catch (e) {
        console.log(`· ${what}:\n  ${e.message.replace(/\n/g, '\n  ')}`);
      }
    }
    try {
      await call('hitonexo_create_roadmap', { name: 'Plan', items: [{ name: 'Tarea', start: '2027-02-30', end: '2027-03-01' }] });
    } catch (e) {
      console.log(`· fecha inválida:\n  ${e.message.replace(/\n/g, '\n  ')}`);
    }
  }
  console.log('\nListo. En HitoNexo, Ctrl+Z deshace cada paso de la IA por separado.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  child.stdin.end();
}
