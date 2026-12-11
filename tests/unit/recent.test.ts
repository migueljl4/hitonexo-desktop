import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { formatModified, isProjectPath, recentDisplayName } from '../../src/renderer/recentFormat';

const { RecentStore, addEntry, removeEntry, parseList, MAX_RECENT } = createRequire(import.meta.url)('../../electron/recent.js');

const e = (path: string, name = '') => ({ path, name, openedAt: '2026-12-01T10:00:00.000Z' });

describe('lista de recientes (funciones puras)', () => {
  it('añade al principio, sin duplicados y con límite', () => {
    let list: any[] = [];
    for (let i = 0; i < MAX_RECENT + 3; i++) list = addEntry(list, e(`/p/${i}.hitonexo`, `P${i}`), 'linux');
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0].path).toBe(`/p/${MAX_RECENT + 2}.hitonexo`);
    list = addEntry(list, e('/p/5.hitonexo'), 'linux');
    expect(list[0]).toMatchObject({ path: '/p/5.hitonexo', name: 'P5' }); // conserva el nombre anterior
    expect(list.filter((x: any) => x.path === '/p/5.hitonexo')).toHaveLength(1);
  });

  it('en Windows compara rutas sin distinguir mayúsculas ni barras', () => {
    let list = addEntry([], e('C:\\Proyectos\\Plan.hitonexo', 'Plan'), 'win32');
    list = addEntry(list, e('c:/proyectos/plan.HITONEXO', 'Plan 2'), 'win32');
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Plan 2');
    expect(removeEntry(list, 'C:\\PROYECTOS\\Plan.hitonexo', 'win32')).toHaveLength(0);
  });

  it('descarta entradas mal formadas al leer', () => {
    expect(parseList(null, 'linux')).toEqual([]);
    expect(parseList({ items: 'x' }, 'linux')).toEqual([]);
    const list = parseList({ items: [null, { path: 3 }, { path: '/a.hitonexo', name: 'A' }, { path: '/a.hitonexo' }, { path: '/b.hitonexo' }] }, 'linux');
    expect(list.map((x: any) => x.path)).toEqual(['/a.hitonexo', '/b.hitonexo']);
    expect(list[1].name).toBe('');
  });
});

describe('RecentStore (archivo recent.json)', () => {
  it('persiste, marca los que ya no existen y los limpia', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hn-recent-'));
    const a = join(dir, 'a.hitonexo');
    const b = join(dir, 'b.hitonexo');
    writeFileSync(a, '{}');
    writeFileSync(b, '{}');
    const store = new RecentStore(join(dir, 'datos', 'recent.json'));
    await Promise.all([store.add(a, 'Proyecto A'), store.add(b, 'Proyecto B')]);
    rmSync(b);

    // Otra instancia lee el mismo archivo (como al reiniciar la app).
    const again = new RecentStore(join(dir, 'datos', 'recent.json'));
    const list = await again.list();
    expect(list.map((x: any) => [x.name, x.exists])).toEqual([['Proyecto B', false], ['Proyecto A', true]]);
    expect(list[1].modifiedAt).toMatch(/^\d{4}-/);
    expect(list[0].modifiedAt).toBeNull();

    await again.removeMissing();
    expect((await again.list()).map((x: any) => x.name)).toEqual(['Proyecto A']);
    await again.remove(a);
    expect(await again.list()).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'datos', 'recent.json'), 'utf8'))).toEqual({ version: 1, items: [] });
  });

  it('un recent.json dañado no impide arrancar', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hn-recent-'));
    writeFileSync(join(dir, 'recent.json'), '{no es json');
    const store = new RecentStore(join(dir, 'recent.json'));
    expect(await store.list()).toEqual([]);
    await store.add(join(dir, 'x.hitonexo'), 'X');
    expect((await store.list()).map((x: any) => x.name)).toEqual(['X']);
  });
});

describe('textos de la pantalla de inicio', () => {
  const now = new Date(2026, 11, 11, 15, 30);
  it('formatea la fecha de modificación', () => {
    expect(formatModified(new Date(2026, 11, 11, 15, 29, 40).toISOString(), now)).toBe('hace un momento');
    expect(formatModified(new Date(2026, 11, 11, 15, 5).toISOString(), now)).toBe('hace 25 min');
    expect(formatModified(new Date(2026, 11, 11, 9, 7).toISOString(), now)).toBe('hoy, 9:07');
    expect(formatModified(new Date(2026, 11, 10, 18, 45).toISOString(), now)).toBe('ayer, 18:45');
    expect(formatModified(new Date(2026, 2, 3, 12, 0).toISOString(), now)).toBe('3 mar 2026');
    expect(formatModified(null, now)).toBe('');
    expect(formatModified('no es fecha', now)).toBe('');
  });

  it('usa el nombre del proyecto o, si falta, el del archivo', () => {
    expect(recentDisplayName({ name: 'Lanzamiento', path: 'C:\\x\\a.hitonexo' })).toBe('Lanzamiento');
    expect(recentDisplayName({ name: ' ', path: 'C:\\x\\Mi plan.hitonexo' })).toBe('Mi plan');
    expect(recentDisplayName({ name: '', path: '/home/u/b.HITONEXO' })).toBe('b');
  });

  it('reconoce los archivos de proyecto', () => {
    expect(isProjectPath('C:\\a\\Plan.HitoNexo')).toBe(true);
    expect(isProjectPath('/a/plan.json')).toBe(false);
  });
});
