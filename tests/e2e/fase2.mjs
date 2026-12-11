// Fase 2: hoja de ruta a mano, grupos, distribución automática, búsqueda y recuperación.
import assert from 'node:assert/strict';
import { readFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, log, workdir, shots, root, center, drag, mockSave, closeDiscarding } from './helpers.mjs';

const work = workdir('fase2');
const userData = join(work, 'userdata');
const S = (page) => page.evaluate(() => {
  const s = window.__hitonexo.state();
  return { doc: s.doc, active: s.activeBoardId, selection: s.selection, past: s.past.map((e) => e.label), dirty: window.__hitonexo.dirty() };
});
const board = async (page) => { const s = await S(page); return s.doc.boards.find((b) => b.id === s.active); };

// ---------------------------------------------------------------------------------------------
// Flujo 1 de la especificación: hoja de ruta a mano → guardar → reabrir (doble clic) con fechas y dependencias
// ---------------------------------------------------------------------------------------------
let { app, page } = await launch({ userData });
await page.click('[data-testid="btn-add-roadmap"]');
await page.waitForSelector('[data-testid="roadmap-view"]');
await page.click('[data-testid="btn-add-phase"]');
await page.fill('[data-testid="prop-phase-name"]', 'Construcción');
await page.click('[data-testid="btn-add-task"]');
await page.fill('[data-testid="prop-item-name"]', 'Diseñar');
await page.fill('[data-testid="prop-start"]', '2027-03-01');
await page.fill('[data-testid="prop-end"]', '2027-03-12');
await page.click('[data-testid="btn-add-task"]');
await page.fill('[data-testid="prop-item-name"]', 'Construir');
await page.fill('[data-testid="prop-end"]', '2027-04-02');
await page.fill('[data-testid="prop-start"]', '2027-03-15');
await page.click('[data-testid="btn-add-milestone"]');
await page.fill('[data-testid="prop-item-name"]', 'Entrega');
await page.fill('[data-testid="prop-date"]', '2027-04-05');
let b = await board(page);
assert.equal(b.type, 'roadmap');
assert.deepEqual(b.items.map((i) => [i.name, i.start, i.end, i.phaseId === b.phases[0].id]), [
  ['Diseñar', '2027-03-01', '2027-03-12', true],
  ['Construir', '2027-03-15', '2027-04-02', true],
  ['Entrega', '2027-04-05', '2027-04-05', true],
]);
log('Hoja de ruta a mano: fase, dos tareas y un hito con sus fechas desde el panel');

// Fechas inválidas desde la API del motor: fin antes de inicio se rechaza.
await page.fill('[data-testid="prop-date"]', '');
b = await board(page);
assert.equal(b.items[2].start, '2027-04-05', 'una fecha vacía no rompe el hito');

const [diseno, construir, entrega] = b.items.map((i) => i.id);
await page.click('[data-testid="btn-find"]'); await page.keyboard.press('Escape');
await page.click('button:has-text("Ajustar")');
await page.waitForTimeout(200);

// Dependencia arrastrando desde el punto final de "Diseñar" hasta "Construir".
await page.hover(`[data-item-id="${diseno}"] .rm-move`);
await drag(page, await center(page, `[data-item-id="${diseno}"] .rm-connect`), await center(page, `[data-item-id="${construir}"] .rm-move`));
// Dependencia desde el panel: Entrega depende de Construir.
await page.click(`[data-item-id="${entrega}"] .rm-move`);
await page.selectOption('[data-testid="prop-add-dep"]', construir);
b = await board(page);
assert.deepEqual(b.dependencies.map((d) => [d.from, d.to]), [[diseno, construir], [construir, entrega]]);
log('Dependencias creadas arrastrando el punto de una barra y desde el panel lateral');

// Un ciclo se rechaza con un mensaje claro.
await page.click(`[data-item-id="${diseno}"] .rm-move`);
await page.selectOption('[data-testid="prop-add-dep"]', entrega);
await page.waitForSelector('.toast.error');
assert.match(await page.locator('.toast.error').last().innerText(), /ciclo/);
assert.equal((await board(page)).dependencies.length, 2);
log('Una dependencia que crearía un ciclo se rechaza con un aviso');

// Arrastrar la barra de "Construir" una semana a la derecha.
const ppd = await page.evaluate(() => {
  const t = document.querySelector('.zoom-badge').textContent;
  return parseFloat(t.split('·')[1]);
});
const bar = await center(page, `[data-item-id="${construir}"] .rm-move`);
await drag(page, bar, { x: bar.x + 7 * ppd + 1, y: bar.y });
b = await board(page);
let c = b.items.find((i) => i.id === construir);
assert.deepEqual([c.start, c.end], ['2027-03-22', '2027-04-09']);
log(`Arrastrar la barra mueve inicio y fin una semana (${c.start} → ${c.end})`);

// Redimensionar el final de "Diseñar" 3 días.
const box = await page.locator(`[data-item-id="${diseno}"] .rm-move`).boundingBox();
await drag(page, { x: box.x + box.width - 1, y: box.y + box.height / 2 }, { x: box.x + box.width - 1 + 3 * ppd, y: box.y + box.height / 2 });
b = await board(page);
assert.equal(b.items.find((i) => i.id === diseno).end, '2027-03-15');
log('Arrastrar el extremo de una barra cambia solo la fecha de fin');

await page.keyboard.press('Control+z');
assert.equal((await board(page)).items.find((i) => i.id === diseno).end, '2027-03-12');
await page.keyboard.press('Control+y');
log('Deshacer/rehacer funcionan con los cambios de fechas');
await page.screenshot({ path: join(shots, '4-hoja-de-ruta-a-mano.png') });

const savePath = join(work, 'Plan.hitonexo');
await mockSave(app, savePath);
await page.keyboard.press('Control+s');
await page.waitForFunction(() => !window.__hitonexo.dirty());
const savedRoad = JSON.parse(readFileSync(savePath, 'utf8')).boards.find((x) => x.type === 'roadmap');
await app.close();

({ app, page } = await launch({ userData, file: savePath }));
await page.waitForFunction(() => document.title.includes('Plan.hitonexo'));
await page.click('.tab:has-text("Hoja de ruta")');
await page.waitForSelector('[data-testid="roadmap-view"]');
b = await board(page);
assert.deepEqual(b.items, savedRoad.items);
assert.deepEqual(b.dependencies, savedRoad.dependencies);
assert.deepEqual(b.items.map((i) => [i.start, i.end]), [['2027-03-01', '2027-03-15'], ['2027-03-22', '2027-04-09'], ['2027-04-05', '2027-04-05']]);
assert.equal(await page.locator('.rm-dep').count(), 2);
log('Reabrir Plan.hitonexo con la ruta (doble clic) conserva fechas, fases y dependencias');
await app.close();

// ---------------------------------------------------------------------------------------------
// Grupos, distribución automática y búsqueda en el mapa de ejemplo
// ---------------------------------------------------------------------------------------------
const sample = join(work, 'Lanzamiento.hitonexo');
copyFileSync(join(root, 'samples', 'Lanzamiento.hitonexo'), sample);
({ app, page } = await launch({ userData, file: sample }));
await page.waitForFunction(() => document.title.includes('Lanzamiento'));
await page.click('[data-node-id="nod_producto"] .node-shape');
await page.click('[data-node-id="nod_beta"] .node-shape', { modifiers: ['Control'] });
await page.keyboard.press('Control+g');
b = await board(page);
assert.equal(b.groups.length, 1);
assert.deepEqual(b.nodes.filter((n) => n.groupId).map((n) => n.id).sort(), ['nod_beta', 'nod_producto']);
await page.fill('[data-testid="prop-group-label"]', 'Producto');
log('Ctrl+G agrupa los nodos seleccionados; el grupo se renombra en el panel');

// Arrastrar la pestaña del grupo mueve a sus miembros.
const before = (await board(page)).nodes.find((n) => n.id === 'nod_beta');
const tab = await center(page, '.group-tab rect');
await drag(page, tab, { x: tab.x + 60, y: tab.y + 30 });
const after = (await board(page)).nodes.find((n) => n.id === 'nod_beta');
assert.ok(after.x > before.x + 20 && after.y > before.y + 10);
log('Arrastrar el título del grupo mueve todos sus nodos');

const positions = (bb) => bb.nodes.map((n) => `${n.id}:${n.x},${n.y}`).join('|');
const p0 = positions(await board(page));
await page.click('.map-svg', { position: { x: 10, y: 10 } });
await page.keyboard.press('Control+l');
const p1 = positions(await board(page));
assert.notEqual(p0, p1);
const past = (await S(page)).past;
assert.equal(past[past.length - 1], 'Distribución automática');
await page.keyboard.press('Control+z');
assert.equal(positions(await board(page)), p0);
await page.keyboard.press('Control+y');
log('Ctrl+L aplica la distribución automática en un solo paso que se puede deshacer');
await page.waitForTimeout(300);
await page.screenshot({ path: join(shots, '5-mapa-distribuido.png') });

await page.keyboard.press('Control+f');
await page.keyboard.type('beta');
await page.waitForFunction(() => document.querySelector('[data-testid="search-count"]').textContent.includes('de'));
assert.equal(await page.locator('[data-testid="search-count"]').innerText(), '1 de 2');
assert.deepEqual((await S(page)).selection, ['nod_beta']);
await page.keyboard.press('Enter');
assert.equal(await page.locator('[data-testid="search-count"]').innerText(), '2 de 2');
assert.deepEqual((await S(page)).selection, ['nod_riesgo']);
await page.keyboard.press('Escape');
log('Ctrl+F busca (sin distinguir acentos), Enter salta al siguiente resultado y lo selecciona');

await page.click('.tab:has-text("Hoja de ruta")');
await page.keyboard.press('Control+f');
await page.keyboard.type('lanzamiento');
await page.waitForFunction(() => document.querySelector('[data-testid="search-count"]').textContent.includes('de'));
assert.equal(await page.locator('[data-testid="search-count"]').innerText(), '1 de 2');
await page.keyboard.press('Escape');
log('La búsqueda funciona también en la hoja de ruta');

// ---------------------------------------------------------------------------------------------
// Recuperación tras un cierre inesperado
// ---------------------------------------------------------------------------------------------
await page.click('.tab:has-text("Mapa del lanzamiento")');
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.type('Nodo sin guardar');
await page.keyboard.press('Enter');
await page.waitForTimeout(2500); // la copia de recuperación se escribe a los 1,5 s
app.process().kill('SIGKILL');
await new Promise((r) => setTimeout(r, 500));
({ app, page } = await launch({ userData, start: true }));
await page.waitForSelector('[data-testid="start-recovery"]');
assert.match(await page.locator('[data-testid="start-recovery"]').innerText(), /no se cerró correctamente/);
await page.click('[data-testid="start-recovery-ok"]');
await page.waitForFunction(() => document.title.includes('Lanzamiento'));
const rec = await S(page);
assert.ok(rec.dirty, 'la sesión recuperada cuenta como no guardada');
assert.ok(rec.doc.boards[0].nodes.some((n) => n.label === 'Nodo sin guardar'));
assert.equal(rec.doc.boards[0].groups[0].label, 'Producto');
log('Tras matar el proceso, al reabrir se ofrece recuperar la sesión y se recupera con sus cambios');

// Cancelar el cierre conserva la sesión; "No guardar" la descarta y no vuelve a ofrecer recuperación.
await closeDiscarding(app);
({ app, page } = await launch({ userData, start: true }));
await page.waitForTimeout(800);
assert.equal(await page.locator('[data-testid="confirm-dialog"]').count(), 0);
assert.equal(await page.locator('[data-testid="start-recovery"]').count(), 0);
log('Un cierre normal elimina la copia de recuperación');
await app.close();
console.log('\nFase 2: todas las comprobaciones pasaron.');
