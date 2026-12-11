// Fase 3: API local con token, adaptador MCP, lotes validados y deshacer por lotes.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import readline from 'node:readline';
import { launch, log, workdir, shots, root } from './helpers.mjs';

const work = workdir('fase3');
const userData = join(work, 'userdata');
mkdirSync(userData, { recursive: true });
const PORT = 47931;
const TOKEN = 'e2e'.padEnd(64, '0');
const BASE = `http://127.0.0.1:${PORT}`;
writeFileSync(join(userData, 'api.json'), JSON.stringify({ enabled: false, port: PORT, token: TOKEN }));

const api = async (method, route, body, headers = {}) => {
  const r = await fetch(BASE + route, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
};
const S = (page) => page.evaluate(() => {
  const s = window.__hitonexo.state();
  return { doc: s.doc, active: s.activeBoardId, past: s.past.map((e) => e.label) };
});

let { app, page } = await launch({ userData });

// La API está desactivada por defecto.
await assert.rejects(fetch(`${BASE}/v1/health`));
assert.match(await page.locator('[data-testid="btn-ai"]').innerText(), /desactivada/);
log('La API local está desactivada por defecto (no escucha)');

// Se activa desde la app.
await page.click('[data-testid="btn-ai"]');
await page.click('[data-testid="ai-enable"]');
await page.waitForFunction(() => document.querySelector('[data-testid="btn-ai"]').textContent.includes('conectable'));
await page.screenshot({ path: join(shots, '6-ajustes-ia.png') });
await page.keyboard.press('Escape');
const health = await (await fetch(`${BASE}/v1/health`)).json();
assert.equal(health.app, 'HitoNexo');
log('Al activarla desde «IA» escucha en 127.0.0.1 y lo indica en la barra');

// Seguridad: token, Origin y Host.
assert.equal((await api('GET', '/v1/project', undefined, { Authorization: 'Bearer malo' })).status, 401);
assert.equal((await fetch(`${BASE}/v1/project`)).status, 401);
assert.equal((await api('GET', '/v1/project', undefined, { Origin: 'http://evil.example' })).status, 403);
const badHost = execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-H', 'Host: evil.example', '-H', `Authorization: Bearer ${TOKEN}`, `${BASE}/v1/project`]).toString();
assert.equal(badHost, '403');
log('Sin token → 401; desde un navegador (Origin) u otro Host → 403');

// ---------------------------------------------------------------------------------------------
// Flujo 2 de la especificación: un cliente MCP crea un mapa con la app abierta; edición manual;
// deshacer en pasos separados.
// ---------------------------------------------------------------------------------------------
const mcp = spawn(process.execPath, [join(root, 'mcp', 'hitonexo-mcp.js')], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, HITONEXO_USER_DATA: userData } });
const rl = readline.createInterface({ input: mcp.stdout });
const waiting = new Map();
rl.on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
let seq = 0;
const rpc = (method, params) => new Promise((r) => { const id = ++seq; waiting.set(id, r); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
assert.equal(init.result.serverInfo.name, 'hitonexo');
const tools = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
assert.deepEqual(tools, ['hitonexo_get_project', 'hitonexo_get_board', 'hitonexo_create_roadmap', 'hitonexo_create_node_map', 'hitonexo_apply_batch', 'hitonexo_auto_layout', 'hitonexo_replace_board', 'hitonexo_delete_board']);
log(`El adaptador MCP responde a initialize y expone ${tools.length} herramientas`);

const tool = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const created = await tool('hitonexo_create_node_map', {
  name: 'Mapa de la IA',
  nodes: [
    { id: 'a', label: 'Idea' },
    { id: 'b', label: 'Prototipo' },
    { id: 'c', label: 'Lanzamiento' },
  ],
  edges: [{ from: 'a', to: 'b', label: 'valida' }, { from: 'b', to: 'c' }],
});
assert.ok(!created.isError, created.content[0].text);
const boardId = created.structuredContent.board.id;
await page.waitForFunction((id) => window.__hitonexo.state().activeBoardId === id, boardId);
assert.equal(await page.locator('[data-node-id]').count(), 3);
assert.equal(await page.locator('[data-edge-id]').count(), 2);
log('Un cliente MCP crea un mapa y aparece al instante en la ventana, sin importar archivos');
await page.waitForTimeout(300);
await page.screenshot({ path: join(shots, '7-mapa-creado-por-ia.png') });

// Edición manual: doble clic en un nodo y nuevo título.
await page.dblclick('[data-node-id="b"] .node-shape');
await page.keyboard.press('Control+a');
await page.keyboard.type('Prototipo v2');
await page.keyboard.press('Enter');
let s = await S(page);
assert.equal(s.doc.boards.find((b) => b.id === boardId).nodes.find((n) => n.id === 'b').label, 'Prototipo v2');
assert.deepEqual(s.past.slice(-2), ['IA: crear «Mapa de la IA»', 'Editar texto del nodo']);

await page.click('.map-svg', { position: { x: 5, y: 5 } });
await page.keyboard.press('Control+z');
s = await S(page);
let b = s.doc.boards.find((x) => x.id === boardId);
assert.ok(b, 'el mapa de la IA sigue existiendo tras el primer Ctrl+Z');
assert.equal(b.nodes.find((n) => n.id === 'b').label, 'Prototipo');
await page.keyboard.press('Control+z');
s = await S(page);
assert.equal(s.doc.boards.find((x) => x.id === boardId), undefined, 'el segundo Ctrl+Z quita el mapa entero');
log('Ctrl+Z deshace primero la edición manual y después, en un solo paso, el mapa creado por la IA');
await page.keyboard.press('Control+y');
await page.keyboard.press('Control+y');
s = await S(page);
assert.equal(s.doc.boards.find((x) => x.id === boardId).nodes.find((n) => n.id === 'b').label, 'Prototipo v2');
log('Ctrl+Y rehace ambos pasos');

// ---------------------------------------------------------------------------------------------
// Validación de lotes y revisión desactualizada
// ---------------------------------------------------------------------------------------------
b = (await api('GET', `/v1/boards/${boardId}`)).body.board;
const rev = b.revision;
let r = await api('POST', `/v1/boards/${boardId}/batch`, { baseRevision: rev, label: 'ampliar', operations: [{ op: 'add_node', id: 'd', label: 'Feedback' }, { op: 'add_edge', from: 'c', to: 'd' }] });
assert.equal(r.status, 200);
assert.equal(r.body.revision, rev + 1);
s = await S(page);
assert.equal(s.past[s.past.length - 1], 'IA: ampliar');
log('Un lote válido se aplica con un solo paso de deshacer («IA: ampliar») y sube la revisión');

r = await api('POST', `/v1/boards/${boardId}/batch`, { baseRevision: rev, operations: [{ op: 'update_node', id: 'a', label: 'X' }] });
assert.equal(r.status, 409);
assert.equal(r.body.error.code, 'STALE_REVISION');
assert.equal(r.body.error.currentRevision, rev + 1);
log('Un lote basado en una revisión antigua se rechaza con 409 STALE_REVISION');

r = await api('POST', `/v1/boards/${boardId}/batch`, { baseRevision: rev + 1, operations: [{ op: 'add_node', id: 'e', label: 'Ok' }, { op: 'add_edge', from: 'e', to: 'fantasma' }] });
assert.equal(r.status, 422);
assert.equal(r.body.error.errors[0].code, 'UNKNOWN_REFERENCE');
assert.match(r.body.error.errors[0].message, /fantasma/);
assert.equal((await S(page)).doc.boards.find((x) => x.id === boardId).nodes.some((n) => n.id === 'e'), false, 'nada aplicado');
log('Una conexión a un nodo inexistente rechaza todo el lote (422) y no cambia nada');

const bad = await tool('hitonexo_create_roadmap', {
  name: 'Plan IA',
  phases: [{ id: 'f', name: 'Fase' }],
  items: [{ id: 't1', name: 'Tarea', start: '2027-02-30', end: '2027-03-04', phaseId: 'f' }, { id: 't2', name: 'Otra', start: '2027-03-10', end: '2027-03-01' }],
  dependencies: [{ from: 't1', to: 'nada' }],
});
assert.ok(bad.isError);
assert.match(bad.content[0].text, /items\[0\].*INVALID_DATE/);
assert.match(bad.content[0].text, /items\[1\].*anterior/);
log('Por MCP, una hoja de ruta con fechas inválidas devuelve errores claros por campo');

const road = await tool('hitonexo_create_roadmap', {
  name: 'Plan IA',
  phases: [{ id: 'f1', name: 'Diseño' }, { id: 'f2', name: 'Entrega' }],
  items: [
    { id: 't1', name: 'Bocetos', start: '2027-03-01', end: '2027-03-05', phaseId: 'f1' },
    { id: 't2', name: 'Maquetas', start: '2027-03-08', end: '2027-03-19', phaseId: 'f1', status: 'in_progress', progress: 30 },
    { id: 'm1', kind: 'milestone', name: 'Aprobación', date: '2027-03-22', phaseId: 'f2' },
  ],
  dependencies: [{ from: 't1', to: 't2' }, { from: 't2', to: 'm1' }],
});
assert.ok(!road.isError, road.content[0].text);
const roadId = road.structuredContent.board.id;
await page.waitForSelector('[data-testid="roadmap-view"]');
assert.equal(await page.locator('.rm-dep').count(), 2);
const rb = (await api('GET', `/v1/boards/${roadId}`)).body.board;
r = await api('POST', `/v1/boards/${roadId}/batch`, { baseRevision: rb.revision, operations: [{ op: 'add_task', id: 't3', name: 'Pruebas', start: '2027-03-15', end: '2027-03-20', phaseId: 'f2' }, { op: 'update_item', id: 'm1', date: '2027-03-24' }, { op: 'add_dependency', from: 't3', to: 'm1' }] });
assert.equal(r.status, 200);
await page.waitForTimeout(200);
assert.equal(await page.locator('.rm-dep').count(), 3);
await page.screenshot({ path: join(shots, '8-hoja-de-ruta-por-ia.png') });
log('Por MCP se crea una hoja de ruta y la API añade tareas, mueve hitos y crea dependencias en vivo');

// Distribución automática solicitada por la IA.
const lay = await tool('hitonexo_auto_layout', { boardId, direction: 'TB' });
assert.ok(!lay.isError, lay.content[0].text);
s = await S(page);
assert.equal(s.past[s.past.length - 1], 'IA: distribuir «Mapa de la IA»');
const nodesTB = s.doc.boards.find((x) => x.id === boardId).nodes;
assert.ok(nodesTB.find((n) => n.id === 'a').y < nodesTB.find((n) => n.id === 'c').y);
log('La IA puede pedir una distribución automática (también deshacible en un paso)');

// ---------------------------------------------------------------------------------------------
// Eliminar y sustituir un tablero piden confirmación en la app
// ---------------------------------------------------------------------------------------------
let pending = tool('hitonexo_delete_board', { boardId: roadId });
await page.waitForSelector('[data-testid="confirm-dialog"]');
assert.match(await page.locator('[data-testid="confirm-dialog"]').innerText(), /eliminar el tablero «Plan IA»/);
await page.click('[data-testid="confirm-cancel"]');
let res = await pending;
assert.ok(res.isError);
assert.match(res.content[0].text, /USER_DECLINED/);
assert.ok((await S(page)).doc.boards.some((x) => x.id === roadId));
log('Eliminar un tablero muestra una confirmación; si el usuario la rechaza, la IA recibe USER_DECLINED');

const cur = (await api('GET', `/v1/boards/${boardId}`)).body.board;
pending = api('PUT', `/v1/boards/${boardId}`, { baseRevision: cur.revision, name: 'Mapa sustituido', nodes: [{ id: 'x', label: 'Único nodo', x: 0, y: 0 }] });
await page.waitForSelector('[data-testid="confirm-dialog"]');
await page.click('[data-testid="confirm-ok"]');
res = await pending;
assert.equal(res.status, 200);
b = (await S(page)).doc.boards.find((x) => x.id === boardId);
assert.equal(b.name, 'Mapa sustituido');
assert.equal(b.nodes.length, 1);
await page.click('.map-svg', { position: { x: 5, y: 5 } });
await page.keyboard.press('Control+z');
b = (await S(page)).doc.boards.find((x) => x.id === boardId);
assert.equal(b.name, 'Mapa de la IA');
assert.equal(b.nodes.length, 4);
log('Sustituir un tablero pide confirmación; aceptado, se aplica y Ctrl+Z lo revierte entero');

mcp.stdin.end();

// ---------------------------------------------------------------------------------------------
// Cliente de ejemplo incluido
// ---------------------------------------------------------------------------------------------
const out = execFileSync(process.execPath, [join(root, 'examples', 'cliente-mcp-ejemplo.mjs'), '--errores'], { env: { ...process.env, HITONEXO_USER_DATA: userData } }).toString();
assert.match(out, /Mapa creado/);
assert.match(out, /Lote aplicado/);
assert.match(out, /STALE_REVISION/);
assert.match(out, /UNKNOWN_REFERENCE/);
assert.match(out, /INVALID_DATE/);
s = await S(page);
const arq = s.doc.boards.find((x) => x.name === 'Arquitectura (IA)');
assert.equal(arq.nodes.length, 7);
assert.equal(s.active, arq.id);
log('examples/cliente-mcp-ejemplo.mjs funciona de principio a fin contra la app abierta');
await page.waitForTimeout(300);
await page.screenshot({ path: join(shots, '9-cliente-ejemplo.png') });

// Desactivar la API la apaga.
await page.click('[data-testid="btn-ai"]');
await page.click('[data-testid="ai-enable"]');
await page.waitForFunction(() => document.querySelector('[data-testid="btn-ai"]').textContent.includes('desactivada'));
await assert.rejects(fetch(`${BASE}/v1/health`));
log('Al desactivarla deja de escuchar');

await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }); });
await app.close();
console.log('\nFase 3: todas las comprobaciones pasaron.');
