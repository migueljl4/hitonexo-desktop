// Genera los iconos rasterizados de HitoNexo a partir de los SVG originales.
//
//   npm run make-icons
//
// Originales (build/icon-src/):
//   hitonexo.svg               icono de la aplicación (ventana, accesos directos, instalador)
//   hitonexo-16.svg            la misma figura ajustada a mano a la cuadrícula de 16 px
//   hitonexo-archivo.svg       icono de los archivos .hitonexo
//   hitonexo-archivo-16.svg    su variante de 16 px
//
// Salida (build/):
//   icon.ico   16, 20, 24, 32, 40, 48, 64, 128 y 256 px
//   icon.png   512 px (Linux y ventana)
//   file.ico   16 … 256 px
//   file.png   256 px
//
// El .ico guarda cada tamaño como PNG (formato admitido desde Windows Vista).
import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (name) => readFileSync(join(root, 'build', 'icon-src', name), 'utf8');
const out = (name) => join(root, 'build', name);

const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

async function render(page, svg, size) {
  await page.setViewportSize({ width: size, height: size });
  const sized = svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:transparent">${sized}</body></html>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

function buildIco(entries) {
  // entries: [{ size, png }]
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // tipo: icono
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach(({ size, png }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2); // paleta
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4); // planos
    dir.writeUInt16LE(32, o + 6); // bits por píxel
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

// Usa el Chromium de Playwright; CHROMIUM_PATH permite indicar otro ejecutable.
const executablePath = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const page = await browser.newPage();
try {
  for (const [name, big, small, pngSize] of [
    ['icon', 'hitonexo.svg', 'hitonexo-16.svg', 512],
    ['file', 'hitonexo-archivo.svg', 'hitonexo-archivo-16.svg', 256],
  ]) {
    const svgBig = src(big);
    const svgSmall = src(small);
    const entries = [];
    for (const size of ICO_SIZES) {
      entries.push({ size, png: await render(page, size === 16 ? svgSmall : svgBig, size) });
    }
    writeFileSync(out(`${name}.ico`), buildIco(entries));
    writeFileSync(out(`${name}.png`), await render(page, svgBig, pngSize));
    console.log(`build/${name}.ico (${ICO_SIZES.join(', ')} px) y build/${name}.png (${pngSize} px)`);
  }
} finally {
  await browser.close();
}
