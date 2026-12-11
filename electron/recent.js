// Proyectos recientes: lista persistente en la carpeta de datos de usuario (recent.json).
// Las funciones puras (addEntry, removeEntry, parseList) se prueban por separado; RecentStore
// añade la lectura y escritura atómica y comprueba en disco si cada archivo sigue existiendo.
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./fileio');

const MAX_RECENT = 10;

/** Clave para comparar rutas: en Windows no distingue mayúsculas ni el tipo de barra. */
function pathKey(p, platform = process.platform) {
  const norm = platform === 'win32' ? path.win32.normalize(p) : path.normalize(p);
  return platform === 'win32' ? norm.toLowerCase() : norm;
}

/** Normaliza el contenido leído de recent.json; descarta entradas mal formadas o repetidas. */
function parseList(raw, platform = process.platform) {
  const items = raw && Array.isArray(raw.items) ? raw.items : [];
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it || typeof it.path !== 'string' || !it.path) continue;
    const key = pathKey(it.path, platform);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      path: it.path,
      name: typeof it.name === 'string' ? it.name.slice(0, 200) : '',
      openedAt: typeof it.openedAt === 'string' ? it.openedAt : new Date(0).toISOString(),
    });
    if (out.length >= MAX_RECENT) break;
  }
  return out;
}

/** Pone la ruta al principio de la lista (sin duplicados) y recorta al límite. */
function addEntry(list, entry, platform = process.platform, limit = MAX_RECENT) {
  const key = pathKey(entry.path, platform);
  const prev = list.find((e) => pathKey(e.path, platform) === key);
  const next = {
    path: entry.path,
    name: (entry.name || (prev && prev.name) || '').slice(0, 200),
    openedAt: entry.openedAt || new Date().toISOString(),
  };
  return [next, ...list.filter((e) => pathKey(e.path, platform) !== key)].slice(0, limit);
}

function removeEntry(list, p, platform = process.platform) {
  const key = pathKey(p, platform);
  return list.filter((e) => pathKey(e.path, platform) !== key);
}

class RecentStore {
  /** @param {string} file ruta de recent.json */
  constructor(file, platform = process.platform) {
    this.file = file;
    this.platform = platform;
    /** @type {Promise<unknown>} las escrituras se encadenan para no pisarse */
    this.queue = Promise.resolve();
  }

  async read() {
    try {
      return parseList(JSON.parse(await fs.promises.readFile(this.file, 'utf8')), this.platform);
    } catch {
      return [];
    }
  }

  async write(list) {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, JSON.stringify({ version: 1, items: list }, null, 2));
  }

  /** Ejecuta un cambio sobre la lista de forma secuencial y la guarda. */
  update(fn) {
    const run = this.queue.then(async () => {
      const next = fn(await this.read());
      await this.write(next);
      return next;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  add(p, name) {
    return this.update((list) => addEntry(list, { path: path.resolve(p), name }, this.platform));
  }

  remove(p) {
    return this.update((list) => removeEntry(list, p, this.platform));
  }

  /** Quita de la lista los archivos que ya no existen. */
  async removeMissing() {
    const list = await this.read();
    const exists = await Promise.all(list.map((e) => statFile(e.path).then((st) => !!st)));
    const missing = list.filter((_, i) => !exists[i]).map((e) => pathKey(e.path, this.platform));
    return this.update((cur) => cur.filter((e) => !missing.includes(pathKey(e.path, this.platform))));
  }

  /** Lista con el estado de cada archivo en disco: existe y fecha de última modificación. */
  async list() {
    await this.queue;
    const list = await this.read();
    return Promise.all(
      list.map(async (e) => {
        const st = await statFile(e.path);
        return { ...e, exists: !!st, modifiedAt: st ? st.mtime.toISOString() : null };
      }),
    );
  }
}

async function statFile(p) {
  try {
    const st = await fs.promises.stat(p);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

module.exports = { RecentStore, addEntry, removeEntry, parseList, pathKey, MAX_RECENT };
