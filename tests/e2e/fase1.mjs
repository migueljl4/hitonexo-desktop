// Prueba de extremo a extremo de la fase 1 con la app real (Electron + Playwright).
// Uso: npm run e2e   (en Linux sin pantalla: xvfb-run -a npm run e2e)
import { _electron as electron } from 'playwright';
import { mkdtempSync, readFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import electronPath from 'electron';

const root = resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(join(tmpdir(), 'hitonexo-e2e-'));
const shots = join(root, 'tests', 'e2e', 'screenshots');
mkdirSync(shots, { recursive: true });
const userData = join(work, 'userdata');
const extraArgs = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
const log = (m) => console.log(`✓ ${m}`);

async function launch(fileArg) {
  const app = await electron.launch({
    executablePath: electronPath,
    args: [...extraArgs, root, ...(fileArg ? [fileArg] : [])],
    env: { ...process.env, HITONEXO_USER_DATA: userData },
  });
  const page = await app.firstWindow();
  // Sin archivo, HitoNexo arranca en la pantalla de inicio: «Nuevo proyecto» lleva al editor.
  if (!fileArg) await page.click('[data-testid="start-new"]');
  await page.waitForSelector('[data-testid="map-view"], [data-testid="roadmap-view"]');
  await page.setViewportSize?.({ width: 1360, height: 860 }).catch(() => {});
  return { app, page };
}

const boardState = (page) =>
  page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-node-id]')].map((g) => ({ id: g.getAttribute('data-node-id'), label: g.querySelector('.node-label')?.textContent }));
    const edges = [...document.querySelectorAll('[data-edge-id]')].map((g) => ({ id: g.getAttribute('data-edge-id'), label: g.querySelector('text')?.textContent ?? '' }));
    return { nodes, edges, title: document.title };
  });

async function center(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// ---------------------------------------------------------------------------------------------
// Flujo 1: crear un mapa a mano, conectar nodos, deshacer/rehacer y guardar como .hitonexo
// ---------------------------------------------------------------------------------------------
let { app, page } = await launch();
assert.match(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), /HitoNexo/);
log('La ventana se abre con el título HitoNexo');

await page.click('[data-testid="btn-add-node"]');
await page.keyboard.type('Inicio');
await page.keyboard.press('Enter');
const canvas = await page.locator('.map-svg').boundingBox();
await page.mouse.dblclick(canvas.x + canvas.width * 0.8, canvas.y + canvas.height * 0.3);
await page.keyboard.type('Fin');
await page.keyboard.press('Enter');
let st = await boardState(page);
assert.deepEqual(st.nodes.map((n) => n.label), ['Inicio', 'Fin']);
log('Se crean dos nodos (botón + Nodo y doble clic en el lienzo) y se edita su título');

// Conectar: arrastrar desde el punto del primer nodo hasta el segundo.
const [n1, n2] = st.nodes.map((n) => n.id);
await page.hover(`[data-node-id="${n1}"]`);
const h = await center(page, `[data-handle-for="${n1}"]`);
const t = await center(page, `[data-node-id="${n2}"] .node-shape`);
await page.mouse.move(h.x, h.y);
await page.mouse.down();
await page.mouse.move((h.x + t.x) / 2, (h.y + t.y) / 2, { steps: 5 });
await page.mouse.move(t.x, t.y, { steps: 5 });
await page.mouse.up();
st = await boardState(page);
assert.equal(st.edges.length, 1, 'debería haber una conexión');
log('Arrastrar desde el punto de un nodo hasta otro crea una conexión con flecha');

// Etiqueta de la conexión desde el panel lateral.
{
  const p = await center(page, `[data-edge-id="${st.edges[0].id}"] .edge-line`);
  await page.mouse.click(p.x, p.y);
}
await page.fill('[data-testid="prop-edge-label"]', 'conduce a');
await page.click('.map-svg', { position: { x: 20, y: 20 } });
st = await boardState(page);
assert.equal(st.edges[0].label, 'conduce a');
log('La conexión recibe una etiqueta desde el panel de propiedades');

// Mover un nodo arrastrándolo.
const before = await page.locator(`[data-node-id="${n1}"] .node-shape`).boundingBox();
await page.mouse.move(before.x + 40, before.y + 20);
await page.mouse.down();
await page.mouse.move(before.x + 140, before.y + 120, { steps: 8 });
await page.mouse.up();
const after = await page.locator(`[data-node-id="${n1}"] .node-shape`).boundingBox();
assert.ok(after.x - before.x > 60 && after.y - before.y > 60, 'el nodo debería moverse');
log('Arrastrar un nodo lo mueve y la conexión lo sigue');

// Deshacer y rehacer: mover, etiqueta, conexión.
await page.keyboard.press('Control+z'); // deshace mover
const undone = await page.locator(`[data-node-id="${n1}"] .node-shape`).boundingBox();
assert.ok(Math.abs(undone.x - before.x) < 2, 'deshacer devuelve el nodo a su sitio');
await page.keyboard.press('Control+z'); // deshace etiqueta
await page.keyboard.press('Control+z'); // deshace conexión
assert.equal((await boardState(page)).edges.length, 0);
await page.keyboard.press('Control+y');
await page.keyboard.press('Control+y');
await page.keyboard.press('Control+y');
st = await boardState(page);
assert.equal(st.edges.length, 1);
assert.equal(st.edges[0].label, 'conduce a');
log('Deshacer y rehacer recorren cada paso (mover, etiqueta, conexión)');

// Selección múltiple y duplicado.
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+d');
st = await boardState(page);
assert.equal(st.nodes.length, 4);
assert.equal(st.edges.length, 2);
await page.keyboard.press('Control+z');
assert.equal((await boardState(page)).nodes.length, 2);
log('Seleccionar todo + Ctrl+D duplica nodos y conexiones; se deshace en un paso');

// Guardar como (se simula el diálogo nativo con una ruta temporal).
const savePath = join(work, 'Mi mapa.hitonexo');
await app.evaluate(({ dialog }, p) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
}, savePath.replace(/\.hitonexo$/, '')); // sin extensión: la app debe añadirla
assert.match(await page.locator('[data-testid="file-indicator"]').innerText(), /●/);
await page.keyboard.press('Control+s');
await page.waitForFunction(() => !document.querySelector('.dirty-dot'));
assert.ok(existsSync(savePath), 'el archivo .hitonexo debería existir');
const saved = JSON.parse(readFileSync(savePath, 'utf8'));
assert.equal(saved.format, 'hitonexo');
assert.equal(saved.schemaVersion, 1);
assert.equal(saved.boards[0].nodes.length, 2);
assert.equal(saved.boards[0].edges[0].label, 'conduce a');
assert.deepEqual(readdirSync(work).filter((f) => f.endsWith('.tmp')), [], 'no deben quedar temporales');
const savedNodes = saved.boards[0].nodes.map(({ id, label, x, y }) => ({ id, label, x, y }));
log(`Ctrl+S guarda como «${savePath.split(/[\\/]/).pop()}» (extensión añadida, JSON válido, sin temporales)`);
await page.screenshot({ path: join(shots, '1-mapa-creado.png') });

// ---------------------------------------------------------------------------------------------
// Flujo 2: aviso de cambios pendientes al cerrar; Cancelar conserva la sesión
// ---------------------------------------------------------------------------------------------
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.type('Sin guardar');
await page.keyboard.press('Enter');
await app.evaluate(({ dialog }) => {
  globalThis.__asked = 0;
  dialog.showMessageBox = async () => (globalThis.__asked++, { response: 2 }); // Cancelar
});
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await page.waitForTimeout(500);
assert.equal(await app.evaluate(() => globalThis.__asked), 1, 'debe preguntar por los cambios');
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1, 'la ventana sigue abierta');
assert.equal((await boardState(page)).nodes.length, 3, 'los cambios siguen ahí');
log('Al cerrar con cambios pendientes pregunta; Cancelar mantiene la ventana y el trabajo');

await app.evaluate(({ dialog }) => {
  dialog.showMessageBox = async () => ({ response: 1 }); // No guardar
});
const closed = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed;
assert.equal(JSON.parse(readFileSync(savePath, 'utf8')).boards[0].nodes.length, 2, 'No guardar no toca el archivo');
log('«No guardar» cierra la app sin modificar el archivo');

// ---------------------------------------------------------------------------------------------
// Flujo 3: reabrir el archivo pasándolo como argumento (lo que hace Windows al hacer doble clic)
// ---------------------------------------------------------------------------------------------
({ app, page } = await launch(savePath));
await page.waitForFunction(() => document.querySelectorAll('[data-node-id]').length === 2);
st = await boardState(page);
assert.deepEqual(st.nodes.map((n) => n.label), ['Inicio', 'Fin']);
assert.equal(st.edges[0].label, 'conduce a');
assert.match(st.title, /Mi mapa\.hitonexo/);
log('Abrir la app con la ruta del archivo (doble clic) recupera nodos, conexión y etiqueta');

// Reabrir y volver a guardar no cambia los datos (ids y posiciones estables).
await page.keyboard.press('Control+s');
await page.waitForTimeout(300);
const resaved = JSON.parse(readFileSync(savePath, 'utf8'));
assert.deepEqual(resaved.boards[0].nodes.map(({ id, label, x, y }) => ({ id, label, x, y })), savedNodes);
assert.equal(resaved.boards[0].edges[0].id, saved.boards[0].edges[0].id);
log('Los identificadores y posiciones se conservan tras reabrir y volver a guardar');

// Segunda instancia: con la app abierta, "doble clic" en otro archivo lo abre en la misma ventana.
const sample = join(work, 'Lanzamiento.hitonexo');
copyFileSync(join(root, 'samples', 'Lanzamiento.hitonexo'), sample);
const second = spawn(electronPath, [...extraArgs, root, sample], { env: { ...process.env, HITONEXO_USER_DATA: userData }, stdio: 'ignore' });
const secondExit = new Promise((r) => second.on('exit', r));
await page.waitForFunction(() => document.title.includes('Lanzamiento'), null, { timeout: 15000 });
await secondExit;
st = await boardState(page);
assert.equal(st.nodes.length, 9);
assert.equal(st.edges.length, 8);
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
log('Abrir otro .hitonexo con la app ya abierta lo carga en la misma ventana (instancia única)');
await page.waitForTimeout(400);
await page.screenshot({ path: join(shots, '2-lanzamiento.png') });

// La pestaña de la hoja de ruta existe y su contenido se conserva al guardar.
await page.click('.tab:has-text("Hoja de ruta")');
await page.waitForSelector('[data-testid="roadmap-view"]');
await page.screenshot({ path: join(shots, '3-hoja-de-ruta.png') });
await page.click('.tab:has-text("Mapa del lanzamiento")');
await app.evaluate(({ dialog }, p) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
}, join(work, 'Lanzamiento copia.hitonexo'));
await page.keyboard.press('Control+Shift+S');
await page.waitForFunction(() => document.title.includes('Lanzamiento copia'));
const copy = JSON.parse(readFileSync(join(work, 'Lanzamiento copia.hitonexo'), 'utf8'));
const orig = JSON.parse(readFileSync(sample, 'utf8'));
assert.deepEqual(copy.boards, orig.boards);
log('Guardar como conserva íntegro el ejemplo Lanzamiento.hitonexo, incluida la hoja de ruta');

// Un archivo dañado muestra un error claro y no reemplaza el proyecto abierto.
const broken = join(work, 'roto.hitonexo');
await import('node:fs').then((fs) => fs.writeFileSync(broken, '{"format":"hitonexo","schemaVersion":1,"project":{},"boards":[{"id":"b","type":"nodemap","nodes":[],"edges":[{"id":"e","from":"x","to":"y"}]}]}'));
await app.evaluate(({ dialog }, p) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
}, broken);
await page.keyboard.press('Control+o');
await page.waitForSelector('.toast.error');
assert.match(await page.locator('.toast.error').innerText(), /inexistente/);
assert.match(await page.title(), /Lanzamiento copia/);
log('Un archivo dañado muestra un error claro y el proyecto abierto sigue intacto');

await app.close();
console.log(`\nTodas las comprobaciones pasaron. Capturas en ${shots}`);
