// Fase 5: pantalla de inicio. Crear, abrir, proyectos recientes (persistentes, con los que ya no
// existen marcados), abrir con el teclado, arrastrar un .hitonexo y recuperar la sesión.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launch, log, workdir, shots, root, mockSave, closeDiscarding } from './helpers.mjs';

const work = workdir('fase5');
const userData = join(work, 'userdata');
const S = (page) => page.evaluate(() => {
  const s = window.__hitonexo.state();
  return { screen: s.screen, doc: s.doc, filePath: s.filePath, dirty: window.__hitonexo.dirty() };
});
const command = (app, cmd) => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows()[0].webContents.send('app:command', c), cmd);
const rows = (page) => page.$$eval('[data-testid="recent-row"]', (els) => els.map((e) => ({
  path: e.getAttribute('data-path'),
  name: e.querySelector('.recent-name')?.firstChild?.textContent,
  missing: e.closest('.recent').classList.contains('missing'),
  date: e.querySelector('.recent-date')?.textContent,
})));
const recentJson = () => JSON.parse(readFileSync(join(userData, 'recent.json'), 'utf8')).items;

// ---------------------------------------------------------------------------------------------
// Primer arranque: pantalla de inicio sin recientes
// ---------------------------------------------------------------------------------------------
let { app, page } = await launch({ userData, start: true });
assert.equal((await S(page)).screen, 'start');
assert.match(await page.locator('[data-testid="recent-empty"]').innerText(), /Todavía no hay proyectos recientes/);
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), 'HitoNexo');
await page.screenshot({ path: join(shots, '20-inicio-vacio.png') });
log('Sin proyecto que abrir, HitoNexo arranca en la pantalla de inicio (sin recientes todavía)');

// Las teclas del editor no hacen nada aquí (N añadiría un nodo a un proyecto invisible).
await page.keyboard.press('n');
await page.keyboard.press('Delete');
assert.equal((await S(page)).screen, 'start');
assert.equal((await S(page)).doc.boards[0].nodes.length, 0);
log('Los atajos del editor no actúan en la pantalla de inicio');

// Crear desde el ejemplo y guardarlo: pasa a recientes.
await page.click('[data-testid="start-sample"]');
await page.waitForSelector('[data-testid="map-view"]');
let st = await S(page);
assert.equal(st.screen, 'editor');
assert.equal(st.filePath, null, 'el ejemplo se abre como copia sin título');
const lanz = join(work, 'Lanzamiento.hitonexo');
await mockSave(app, lanz);
await page.keyboard.press('Control+s');
await page.waitForFunction(() => window.__hitonexo.state().filePath);
await page.waitForTimeout(300);
assert.equal(recentJson()[0].path, lanz);
assert.equal(recentJson()[0].name, 'Lanzamiento');
log('«Crear desde el ejemplo» abre una copia; al guardarla se añade a recientes');

// Cerrar el proyecto vuelve a la pantalla de inicio con el reciente.
await command(app, 'close-project');
await page.waitForSelector('[data-testid="recent-row"]');
let r = await rows(page);
assert.deepEqual(r.map((x) => [x.name, x.path, x.missing]), [['Lanzamiento', lanz, false]]);
assert.match(r[0].date, /^Modificado (hace un momento|hace \d+ min|hoy, )/);
log('Archivo → Cerrar proyecto vuelve al inicio, con nombre, ruta y fecha de modificación');

// Nuevo proyecto vacío, con un nodo, guardado como Plan.hitonexo.
await page.keyboard.press('Control+n');
await page.waitForSelector('[data-testid="map-view"]');
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.type('Idea');
await page.keyboard.press('Enter');
const plan = join(work, 'Plan.hitonexo');
await mockSave(app, plan);
await page.keyboard.press('Control+s');
await page.waitForFunction(() => window.__hitonexo.state().filePath);
log('Ctrl+N en el inicio crea un proyecto vacío');

// Con cambios sin guardar, cerrar el proyecto pregunta (y Cancelar lo deja abierto).
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.press('Escape');
await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 2 }); });
await command(app, 'close-project');
await page.waitForTimeout(400);
assert.equal((await S(page)).screen, 'editor');
await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }); });
await command(app, 'close-project');
await page.waitForSelector('[data-testid="start-screen"]');
r = await rows(page);
assert.equal(r[0].path, plan);
assert.equal(r[1].path, lanz);
log('Cerrar con cambios pregunta (Cancelar sigue en el editor); el último guardado va primero');

// Abrir un reciente con el teclado: Tab hasta la lista, ↓ y Enter.
await page.locator('[data-testid="recent-row"]').first().focus();
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.title.includes('Lanzamiento.hitonexo'));
assert.equal((await S(page)).filePath, lanz);
await page.waitForTimeout(300);
assert.equal(recentJson()[0].path, lanz, 'al abrirlo pasa al primer lugar');
log('Con ↓ y Enter se abre un reciente, que pasa al primer lugar');

// Abrir con el diálogo de archivos desde el inicio.
await command(app, 'close-project');
await page.waitForSelector('[data-testid="start-screen"]');
const otro = join(work, 'Otro.hitonexo');
copyFileSync(join(root, 'samples', 'Lanzamiento.hitonexo'), otro);
await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, otro);
await page.click('[data-testid="start-open"]');
await page.waitForFunction(() => document.title.includes('Otro.hitonexo'));
await command(app, 'close-project');
await page.waitForSelector('[data-testid="recent-row"]');
assert.deepEqual((await rows(page)).map((x) => x.path), [otro, lanz, plan]);
log('«Abrir proyecto…» usa el diálogo y también se añade a recientes');
await app.close();

// ---------------------------------------------------------------------------------------------
// Doble clic en un archivo: se abre directamente y se añade a recientes
// ---------------------------------------------------------------------------------------------
const doble = join(work, 'Doble clic.hitonexo');
copyFileSync(join(root, 'samples', 'Lanzamiento.hitonexo'), doble);
({ app, page } = await launch({ userData, file: doble }));
await page.waitForFunction(() => document.title.includes('Doble clic.hitonexo'));
assert.equal(await page.locator('[data-testid="start-screen"]').count(), 0);
await page.waitForTimeout(300);
assert.equal(recentJson()[0].path, doble);
log('Abrir con doble clic (ruta como argumento) salta la pantalla de inicio y actualiza recientes');
await app.close();

// ---------------------------------------------------------------------------------------------
// Persistencia, archivos que ya no existen, quitar y limpiar
// ---------------------------------------------------------------------------------------------
rmSync(plan);
({ app, page } = await launch({ userData, start: true }));
await page.waitForSelector('[data-testid="recent-row"]');
r = await rows(page);
assert.deepEqual(r.map((x) => [x.path, x.missing]), [[doble, false], [otro, false], [lanz, false], [plan, true]]);
assert.match(await page.locator('.recent.missing').innerText(), /No encontrado/i);
await page.screenshot({ path: join(shots, '21-inicio-recientes.png') });
log('Los recientes se conservan al reiniciar y el que ya no existe se marca «No encontrado»');

// Abrir uno que no existe avisa y no sale del inicio.
await page.locator('.recent.missing [data-testid="recent-row"]').click();
await page.waitForSelector('.toast.error');
assert.match(await page.locator('.toast.error').last().innerText(), /No se encuentra «Plan\.hitonexo»/);
assert.equal((await S(page)).screen, 'start');
await page.click('[data-testid="recent-clean"]');
await page.waitForFunction(() => !document.querySelector('.recent.missing'));
assert.deepEqual((await rows(page)).map((x) => x.path), [doble, otro, lanz]);
assert.equal(await page.locator('[data-testid="recent-clean"]').count(), 0);
log('«Limpiar no encontrados» quita los archivos que ya no existen');

// Quitar uno con el botón × y otro con Supr.
await page.locator('.recent').nth(1).hover();
await page.locator('.recent').nth(1).locator('[data-testid="recent-remove"]').click();
await page.waitForFunction(() => document.querySelectorAll('[data-testid="recent-row"]').length === 2);
await page.locator('[data-testid="recent-row"]').first().focus();
await page.keyboard.press('Delete');
await page.waitForFunction(() => document.querySelectorAll('[data-testid="recent-row"]').length === 1);
assert.deepEqual((await rows(page)).map((x) => x.path), [lanz]);
assert.ok(existsSync(otro) && existsSync(doble), 'quitar de la lista no borra el archivo');
assert.deepEqual(recentJson().map((x) => x.path), [lanz]);
log('× y Supr quitan un proyecto de la lista sin borrar el archivo');

// ---------------------------------------------------------------------------------------------
// Arrastrar un .hitonexo a la ventana
// ---------------------------------------------------------------------------------------------
async function dropFile(filePath) {
  // Un <input type=file> da un File respaldado por disco, como el que trae el explorador al arrastrar.
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.type = 'file';
    i.id = 'e2e-file';
    i.style.display = 'none';
    document.body.appendChild(i);
  });
  await page.setInputFiles('#e2e-file', filePath);
  await page.evaluate(() => {
    const input = document.getElementById('e2e-file');
    const dt = new DataTransfer();
    dt.items.add(input.files[0]);
    input.remove();
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, cancelable: true }));
    window.__e2eDt = dt;
  });
  await page.waitForSelector('[data-testid="drop-overlay"]');
  await page.evaluate(() => window.dispatchEvent(new DragEvent('drop', { dataTransfer: window.__e2eDt, cancelable: true })));
  await page.waitForSelector('[data-testid="drop-overlay"]', { state: 'detached' });
}
await dropFile(otro);
await page.waitForFunction(() => document.title.includes('Otro.hitonexo'));
await page.waitForTimeout(300);
assert.equal(recentJson()[0].path, otro);
log('Arrastrar un .hitonexo a la pantalla de inicio lo abre (y se añade a recientes)');

// Arrastrar algo que no es un proyecto avisa y no cambia nada.
const txt = join(work, 'notas.txt');
copyFileSync(join(root, 'LICENSE'), txt);
await dropFile(txt);
await page.waitForSelector('.toast.error');
assert.match(await page.locator('.toast.error').last().innerText(), /Solo se pueden abrir archivos \.hitonexo/);
assert.equal((await S(page)).filePath, otro);
log('Arrastrar otro tipo de archivo avisa y deja el proyecto como estaba');

// ---------------------------------------------------------------------------------------------
// Recuperación tras un cierre inesperado, ofrecida en la pantalla de inicio
// ---------------------------------------------------------------------------------------------
await page.click('.tab:has-text("Mapa del lanzamiento")');
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.type('Sin guardar');
await page.keyboard.press('Enter');
await page.waitForTimeout(2500);
app.process().kill('SIGKILL');
await new Promise((res) => setTimeout(res, 500));

({ app, page } = await launch({ userData, start: true }));
await page.waitForSelector('[data-testid="start-recovery"]');
assert.match(await page.locator('[data-testid="start-recovery"]').innerText(), /Otro\.hitonexo/);
await page.screenshot({ path: join(shots, '22-inicio-recuperar.png') });

// Crear otro proyecto sin decidir pide confirmación; Cancelar conserva la copia.
await page.click('[data-testid="start-new"]');
await page.waitForSelector('[data-testid="confirm-dialog"]');
assert.match(await page.locator('[data-testid="confirm-dialog"]').innerText(), /se descartará/);
await page.click('[data-testid="confirm-cancel"]');
assert.equal((await S(page)).screen, 'start');
assert.ok(existsSync(join(userData, 'recovery', 'session.json')));
log('Tras un cierre inesperado, el inicio ofrece recuperar; crear otro proyecto pide confirmación');

// Cerrar la app desde el inicio conserva la copia para la próxima vez.
{
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
}
assert.ok(existsSync(join(userData, 'recovery', 'session.json')));
({ app, page } = await launch({ userData, start: true }));
await page.click('[data-testid="start-recovery-ok"]');
await page.waitForSelector('[data-testid="map-view"]');
st = await S(page);
assert.ok(st.dirty);
assert.equal(st.filePath, otro);
assert.ok(st.doc.boards[0].nodes.some((n) => n.label === 'Sin guardar'));
log('Cerrar desde el inicio conserva la copia; «Recuperar» devuelve los cambios sin guardar');

// «No guardar» al salir la elimina; al volver, el inicio ya no ofrece nada.
await closeDiscarding(app);
({ app, page } = await launch({ userData, start: true }));
await page.waitForTimeout(600);
assert.equal(await page.locator('[data-testid="start-recovery"]').count(), 0);
log('Tras descartar, el inicio ya no ofrece recuperar');

// Descartar desde la propia pantalla de inicio.
await page.click('[data-testid="recent-row"]');
await page.waitForSelector('[data-testid="map-view"]');
await page.click('[data-testid="btn-add-node"]');
await page.keyboard.press('Escape');
await page.waitForTimeout(2500);
app.process().kill('SIGKILL');
await new Promise((res) => setTimeout(res, 500));
({ app, page } = await launch({ userData, start: true }));
await page.click('[data-testid="start-recovery-discard"]');
await page.waitForSelector('[data-testid="start-recovery"]', { state: 'detached' });
await page.waitForTimeout(300);
assert.ok(!existsSync(join(userData, 'recovery', 'session.json')));
log('«Descartar» en el inicio borra la copia de recuperación');
await app.close();

console.log('\nFase 5: todas las comprobaciones pasaron.');
