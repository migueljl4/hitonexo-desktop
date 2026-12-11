// Fase 4: exportación PNG/PDF/SVG del tablero completo e importación/exportación JSON.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { launch, log, workdir, shots, root, mockSave } from './helpers.mjs';

const work = workdir('fase4');
const userData = join(work, 'userdata');
const S = (page) => page.evaluate(() => {
  const s = window.__hitonexo.state();
  return { doc: s.doc, active: s.activeBoardId, past: s.past.map((e) => e.label) };
});
async function waitFile(p, ms = 30000) {
  const t0 = Date.now();
  while (!existsSync(p)) {
    if (Date.now() - t0 > ms) throw new Error(`No se creó ${p}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, 200));
}
const sample = join(work, 'Lanzamiento.hitonexo');
copyFileSync(join(root, 'samples', 'Lanzamiento.hitonexo'), sample);
let { app, page } = await launch({ userData, file: sample });
await page.waitForFunction(() => document.title.includes('Lanzamiento'));

// ---------------------------------------------------------------------------------------------
// Flujo 3 de la especificación: exportar un tablero con elementos fuera de la vista inicial
// ---------------------------------------------------------------------------------------------
// Acerca mucho la vista sobre un nodo para que casi todo quede fuera de pantalla.
await page.dblclick('[data-node-id="nod_objetivo"] .node-shape').catch(() => {});
await page.keyboard.press('Escape');
await page.click('.map-svg', { position: { x: 5, y: 5 } });
for (let i = 0; i < 8; i++) await page.keyboard.press('Control+=');
const viewBox = await page.locator('.map-svg').boundingBox();
const offscreen = await page.$$eval('[data-node-id] .node-shape', (els, v) => els.filter((e) => {
  const r = e.getBoundingClientRect();
  return r.right < v.x || r.left > v.x + v.width || r.bottom < v.y || r.top > v.y + v.height;
}).length, viewBox);
assert.ok(offscreen >= 6, `deberían quedar nodos fuera de la vista (fuera: ${offscreen})`);
await page.screenshot({ path: join(shots, '10-vista-antes-de-exportar.png') });
log(`Vista acercada: ${offscreen} de 9 nodos quedan fuera de la pantalla`);

const board = (await S(page)).doc.boards[0];
const pngPath = join(work, 'mapa.png');
await mockSave(app, pngPath.replace(/\.png$/, ''));
await page.keyboard.press('Control+e');
await waitFile(pngPath);
const png = await app.evaluate(({ nativeImage }, p) => {
  const img = nativeImage.createFromPath(p);
  const { width, height } = img.getSize();
  return { width, height, bmp: Array.from(img.toBitmap()) };
}, pngPath);
const minX = Math.min(...board.nodes.map((n) => n.x)), minY = Math.min(...board.nodes.map((n) => n.y));
const maxX = Math.max(...board.nodes.map((n) => n.x + n.width)), maxY = Math.max(...board.nodes.map((n) => n.y + n.height));
const svgW = Math.ceil(maxX - minX + 80);
const scale = png.width / svgW;
assert.ok(Math.abs(scale - 2) < 0.01, `PNG a 2x (escala ${scale})`);
const pixel = (x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.bmp[i + 2], png.bmp[i + 1], png.bmp[i]]; };
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 70;
const found = [];
for (const n of board.nodes) {
  const cx = (n.x - minX + 40) * scale, cy = (n.y + n.height / 2 - minY + 84) * scale;
  let ok = false;
  for (let dx = -4; dx <= 4 && !ok; dx++) for (let dy = -4; dy <= 4 && !ok; dy++) ok = near(pixel(cx + dx, cy + dy), hex(n.color));
  if (ok) found.push(n.label);
}
assert.equal(found.length, board.nodes.length, `todos los nodos deben verse en el PNG (encontrados: ${found.join(', ')})`);
copyFileSync(pngPath, join(shots, '11-exportado.png'));
log(`El PNG (${png.width}×${png.height}) contiene los ${found.length} nodos, también los que estaban fuera de la vista`);

const pdfPath = join(work, 'mapa.pdf');
await mockSave(app, pdfPath);
await page.keyboard.press('Control+p');
await waitFile(pdfPath);
const pdf = readFileSync(pdfPath).toString('latin1');
assert.ok(pdf.startsWith('%PDF'));
const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
assert.equal(pages, 1, 'una sola página');
const mb = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf);
const ptW = parseFloat(mb[1]), ptH = parseFloat(mb[2]);
const svgH = Math.ceil(maxY - minY + 80 + 44);
assert.ok(Math.abs(ptW - svgW * 0.75) < 3 && Math.abs(ptH - svgH * 0.75) < 3, `página del tamaño del tablero completo (${ptW}×${ptH} pt)`);
log(`El PDF es una página de ${Math.round(ptW)}×${Math.round(ptH)} pt con el tablero completo`);

const svgPath = join(work, 'mapa.svg');
await mockSave(app, svgPath);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-export-svg"]');
await waitFile(svgPath);
const svg = readFileSync(svgPath, 'utf8');
for (const n of board.nodes) assert.ok(svg.includes(n.label.split(' ')[0]), `SVG incluye ${n.label}`);
log('El SVG incluye el texto de todos los nodos');

// Hoja de ruta: desplazada al principio, exporta todo el plan.
await page.click('.tab:has-text("Hoja de ruta")');
await page.waitForSelector('[data-testid="roadmap-view"]');
for (let i = 0; i < 4; i++) await page.keyboard.press('Control+=');
await page.evaluate(() => (document.querySelector('.rm-scroll').scrollLeft = 0));
const visibleNames = await page.$$eval('.rm-item', (els) => {
  const sc = document.querySelector('.rm-scroll').getBoundingClientRect();
  return els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < sc.right && r.right > sc.left; }).length;
});
const rmSvgPath = join(work, 'plan.svg');
await mockSave(app, rmSvgPath);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-export-svg"]');
await waitFile(rmSvgPath);
const rmSvg = readFileSync(rmSvgPath, 'utf8');
const road = (await S(page)).doc.boards.find((b) => b.type === 'roadmap');
for (const it of road.items) assert.ok(rmSvg.includes(it.name), `SVG de la hoja de ruta incluye ${it.name}`);
const rmPng = join(work, 'plan.png');
await mockSave(app, rmPng);
await page.keyboard.press('Control+e');
await waitFile(rmPng);
copyFileSync(rmPng, join(shots, '12-hoja-de-ruta-exportada.png'));
log(`La hoja de ruta se exporta completa (${road.items.length} elementos; en pantalla solo se veían ${visibleNames})`);

// ---------------------------------------------------------------------------------------------
// JSON: exportar e importar
// ---------------------------------------------------------------------------------------------
const jsonPath = join(work, 'plan.json');
await mockSave(app, jsonPath);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-export-json-board"]');
await waitFile(jsonPath);
const exported = JSON.parse(readFileSync(jsonPath, 'utf8'));
assert.equal(exported.format, 'hitonexo');
assert.equal(exported.boards.length, 1);
assert.deepEqual(exported.boards[0].items, road.items);
log('Exportar JSON del tablero produce un JSON válido con el mismo contenido');

await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, jsonPath);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-import-json"]');
await page.waitForFunction(() => window.__hitonexo.state().doc.boards.length === 3);
let s = await S(page);
const imported = s.doc.boards[2];
assert.equal(imported.name, 'Hoja de ruta');
assert.equal(s.active, imported.id);
assert.notEqual(imported.id, road.id);
assert.equal(imported.items.length, road.items.length);
const allIds = s.doc.boards.flatMap((b) => [b.id, ...(b.type === 'nodemap' ? [...b.nodes, ...b.edges, ...b.groups] : [...b.phases, ...b.items, ...b.dependencies]).map((x) => x.id)]);
assert.equal(new Set(allIds).size, allIds.length, 'sin ids duplicados tras importar');
assert.equal(imported.dependencies.length, road.dependencies.length);
log('Importar ese JSON añade el tablero con ids nuevos donde chocaban y dependencias intactas');

const structured = join(work, 'estructurado.json');
writeFileSync(structured, JSON.stringify({ type: 'nodemap', name: 'Desde JSON', nodes: [{ id: 'a', label: 'Uno' }, { id: 'b', label: 'Dos' }], edges: [{ from: 'a', to: 'b', label: 'sigue' }] }));
await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, structured);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-import-json"]');
await page.waitForFunction(() => window.__hitonexo.state().doc.boards.length === 4);
assert.equal(await page.locator('[data-edge-id]').count(), 1);
await page.keyboard.press('Control+z');
assert.equal((await S(page)).doc.boards.length, 3);
log('También importa JSON estructurado (mismo formato que la API) y la importación se deshace en un paso');

const brokenJson = join(work, 'roto.json');
writeFileSync(brokenJson, JSON.stringify({ type: 'roadmap', name: 'Mal', items: [{ name: 'X', start: '2027-02-31', end: '2027-03-01' }] }));
await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, brokenJson);
await page.click('[data-testid="btn-export"]');
await page.click('[data-testid="menu-import-json"]');
await page.waitForSelector('.toast.error');
assert.match(await page.locator('.toast.error').last().innerText(), /fecha válida/);
log('Un JSON con fechas inválidas no se importa y explica el motivo');

// Guardar y reabrir con los tableros importados sigue siendo un archivo válido.
const out = join(work, 'con-importados.hitonexo');
await mockSave(app, out);
await page.keyboard.press('Control+Shift+S');
await page.waitForFunction(() => document.title.includes('con-importados'));
await app.close();
({ app, page } = await launch({ userData, file: out }));
await page.waitForFunction(() => document.title.includes('con-importados'));
assert.equal((await S(page)).doc.boards.length, 3);
log('El proyecto con tableros importados se guarda y se reabre sin errores');

await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }); });
await app.close();
console.log('\nFase 4 (exportación e importación): todas las comprobaciones pasaron.');
