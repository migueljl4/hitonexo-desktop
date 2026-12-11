// Escritura atómica: se escribe un archivo temporal en la misma carpeta, se fuerza a disco
// y se renombra sobre el destino. Si algo falla, el archivo original queda intacto.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function writeFileAtomic(target, content) {
  const dir = path.dirname(target);
  const tmp = path.join(dir, `.${path.basename(target)}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const fh = await fs.promises.open(tmp, 'w');
  try {
    await fh.writeFile(content, 'utf8');
    await fh.sync();
  } catch (e) {
    await fh.close().catch(() => {});
    await fs.promises.unlink(tmp).catch(() => {});
    throw e;
  }
  await fh.close();

  // En Windows el renombrado puede fallar momentáneamente si un antivirus o el indexador
  // tiene el archivo abierto: se reintenta unas cuantas veces antes de rendirse.
  let lastErr;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await fs.promises.rename(tmp, target);
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) break;
      await sleep(40 * (attempt + 1));
    }
  }
  if (lastErr) {
    await fs.promises.unlink(tmp).catch(() => {});
    throw lastErr;
  }
  if (process.platform !== 'win32') {
    // Asegura que el renombrado también llega a disco (no aplicable en Windows).
    try {
      const dh = await fs.promises.open(dir, 'r');
      await dh.sync().catch(() => {});
      await dh.close();
    } catch {}
  }
}

const MAX_FILE_BYTES = 200 * 1024 * 1024;

async function readProjectFile(filePath) {
  const st = await fs.promises.stat(filePath);
  if (!st.isFile()) throw new Error('La ruta no es un archivo.');
  if (st.size > MAX_FILE_BYTES) throw new Error('El archivo es demasiado grande.');
  return fs.promises.readFile(filePath, 'utf8');
}

module.exports = { writeFileAtomic, readProjectFile };
