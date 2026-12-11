// Recuperación tras un cierre inesperado: mientras haya cambios sin guardar, se guarda una
// copia de la sesión en la carpeta de datos de la app (cada pocos segundos, de forma atómica).
// Al guardar el proyecto o cerrar normalmente, la copia se elimina.
import { serializeProject } from '../model/format';
import { isDirty, store } from './store';
import { bridge } from './files';

const DELAY_MS = 1500;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastDoc: unknown = null;
let lastDirty = false;

export function startRecovery() {
  // Se parte del estado actual: un cambio que no toca el documento (un aviso, cambiar de
  // pantalla) no debe borrar una copia pendiente de recuperar.
  lastDoc = store.get().doc;
  lastDirty = isDirty(store.get());
  store.subscribe(() => {
    const s = store.get();
    const dirty = isDirty(s);
    if (s.doc === lastDoc && dirty === lastDirty) return;
    lastDoc = s.doc;
    lastDirty = dirty;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, dirty ? DELAY_MS : 0);
  });
}

async function flush() {
  timer = null;
  const s = store.get();
  try {
    if (isDirty(s)) await bridge().writeRecovery(serializeProject(s.doc, bridge().version), s.filePath);
    else await bridge().clearRecovery();
  } catch (e) {
    console.warn('No se pudo actualizar la copia de recuperación', e);
  }
}
