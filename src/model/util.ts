// Utilidades: identificadores, fechas y colores.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function randomChars(n: number): string {
  const bytes = new Uint8Array(n);
  (globalThis.crypto as Crypto).getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

export type IdPrefix = 'prj' | 'brd' | 'phs' | 'tsk' | 'mil' | 'dep' | 'nod' | 'edg' | 'grp';

/** Identificador estable: prefijo + 12 caracteres aleatorios, p. ej. "nod_k3j9x0a1b2c3". */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomChars(12)}`;
}

/** Identificadores válidos: letras, números, "_", "-", "." y ":"; 1 a 64 caracteres. */
export const ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;
export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const DAY = 86400000;

/** Días desde 1970-01-01 (UTC) para una fecha YYYY-MM-DD válida. */
export function dateToDay(s: string): number {
  const m = DATE_RE.exec(s)!;
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY);
}

export function dayToDate(day: number): string {
  const d = new Date(day * DAY);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function addDays(s: string, n: number): string {
  return dayToDate(dateToDay(s) + n);
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isColor(s: unknown): s is string {
  return typeof s === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s);
}

export function clone<T>(v: T): T {
  return structuredClone(v);
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function formatDateShort(s: string): string {
  if (!isValidDate(s)) return s;
  const [y, m, d] = s.split('-');
  return `${+d} ${MONTHS[+m - 1]} ${y}`;
}
export function monthLabel(day: number): string {
  const d = new Date(day * DAY);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
