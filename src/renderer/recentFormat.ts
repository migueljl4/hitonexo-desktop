// Textos de la lista de proyectos recientes (funciones puras, probadas en tests/unit).

/** Nombre que se muestra: el del proyecto o, si no hay, el del archivo sin extensión. */
export function recentDisplayName(entry: { name: string; path: string }): string {
  const name = entry.name.trim();
  if (name) return name;
  const base = entry.path.split(/[\\/]/).pop() || entry.path;
  return base.replace(/\.hitonexo$/i, '') || base;
}

const pad = (n: number) => String(n).padStart(2, '0');
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/** Fecha de modificación legible: «hace un momento», «hoy, 14:05», «ayer, 9:30», «3 mar 2026». */
export function formatModified(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = now.getTime() - d.getTime();
  const time = `${d.getHours()}:${pad(d.getMinutes())}`;
  if (diffMs >= 0 && diffMs < 60_000) return 'hace un momento';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    const m = Math.floor(diffMs / 60_000);
    return `hace ${m} min`;
  }
  if (sameDay(d, now)) return `hoy, ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return `ayer, ${time}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** true si la ruta parece un proyecto HitoNexo. */
export const isProjectPath = (p: string) => /\.hitonexo$/i.test(p);
