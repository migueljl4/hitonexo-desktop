import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { writeFileAtomic } = createRequire(import.meta.url)('../../electron/fileio.js');

describe('escritura atómica', () => {
  it('crea y reemplaza el archivo sin dejar temporales', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hn-'));
    const f = join(dir, 'a.hitonexo');
    await writeFileAtomic(f, 'uno');
    await writeFileAtomic(f, 'dos');
    expect(readFileSync(f, 'utf8')).toBe('dos');
    expect(readdirSync(dir)).toEqual(['a.hitonexo']);
  });

  it('si el guardado falla, el destino queda intacto y se limpia el temporal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hn-'));
    const target = join(dir, 'b.hitonexo');
    mkdirSync(target); // un directorio con contenido no se puede reemplazar por un archivo
    writeFileSync(join(target, 'dentro.txt'), 'original');
    await expect(writeFileAtomic(target, 'nuevo')).rejects.toBeTruthy();
    expect(readFileSync(join(target, 'dentro.txt'), 'utf8')).toBe('original');
    expect(readdirSync(dir)).toEqual(['b.hitonexo']);
  });

  it('falla sin crear nada si la carpeta no existe', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hn-'));
    await expect(writeFileAtomic(join(dir, 'no', 'c.hitonexo'), 'x')).rejects.toBeTruthy();
    expect(readdirSync(dir)).toEqual([]);
  });
});
