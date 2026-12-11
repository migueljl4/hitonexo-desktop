// Utilidades comunes de las pruebas de extremo a extremo.
import { _electron as electron } from 'playwright';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import electronPath from 'electron';

export const root = resolve(import.meta.dirname, '..', '..');
export const shots = join(root, 'tests', 'e2e', 'screenshots');
mkdirSync(shots, { recursive: true });
export const extraArgs = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
export { electronPath };

export function workdir(name) {
  return mkdtempSync(join(tmpdir(), `hitonexo-${name}-`));
}

export const log = (m) => console.log(`✓ ${m}`);

/**
 * Abre HitoNexo. Sin archivo arranca en la pantalla de inicio: con `start: true` se queda ahí;
 * si no, pulsa «Nuevo proyecto» para llegar al editor como antes.
 */
export async function launch({ userData, file, env = {}, start = false }) {
  const app = await electron.launch({
    executablePath: electronPath,
    args: [...extraArgs, root, ...(file ? [file] : [])],
    env: { ...process.env, HITONEXO_USER_DATA: userData, ...env },
  });
  const page = await app.firstWindow();
  if (start) {
    await page.waitForSelector('[data-testid="start-screen"]');
    return { app, page };
  }
  await page.waitForSelector('[data-testid="map-view"], [data-testid="roadmap-view"], [data-testid="start-screen"], [data-testid="confirm-dialog"]');
  if (!file && (await page.locator('[data-testid="start-screen"]').count()) && !(await page.locator('[data-testid="start-recovery"]').count())) {
    await page.click('[data-testid="start-new"]');
  }
  return { app, page };
}

export async function center(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`No visible: ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function drag(page, from, to, steps = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

export async function mockSave(app, filePath) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, filePath);
}

export async function closeDiscarding(app) {
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 });
  });
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
}

/** Estado del documento en memoria (lo lee del título y del DOM; para datos exactos se usa el archivo guardado). */
export const domIds = (page, attr) => page.$$eval(`[${attr}]`, (els, a) => els.map((e) => e.getAttribute(a)), attr);
