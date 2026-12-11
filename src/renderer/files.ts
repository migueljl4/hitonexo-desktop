// Acciones de archivo: nuevo, abrir, guardar, guardar como y cierre con cambios pendientes.
import { FormatError, newProject, parseProject, serializeProject } from '../model/format';
import { isDirty, loadDoc, markSaved, store, toast } from './store';

export interface HitoNexoBridge {
  version: string;
  platform: string;
  openDialog(): Promise<{ filePath: string; content: string } | null>;
  readFile(filePath: string): Promise<{ filePath: string; content: string }>;
  save(filePath: string, content: string): Promise<{ filePath: string }>;
  saveAs(suggestedName: string, content: string): Promise<{ filePath: string } | null>;
  askUnsaved(name: string): Promise<'save' | 'discard' | 'cancel'>;
  setTitle(title: string, dirty: boolean): void;
  confirmClose(): void;
  rendererReady(): Promise<{ openFile: string | null; recovery: { filePath: string | null; content: string; savedAt: string } | null }>;
  writeRecovery(content: string, filePath: string | null): Promise<void>;
  clearRecovery(): Promise<void>;
  onCommand(cb: (cmd: string, arg?: string) => void): void;
  onApiRequest(cb: (req: { id: number; method: string; params: any }) => void): void;
  apiRespond(id: number, reply: { status: number; body: unknown }): void;
  apiStatus(): Promise<ApiStatus | null>;
  apiUpdate(patch: { enabled?: boolean; port?: number; regenerateToken?: boolean }): Promise<ApiStatus | null>;
  mcpInfo(): Promise<{ exePath: string; mcpScript: string; packaged: boolean }>;
  onApiStatus(cb: (st: ApiStatus) => void): void;
  exportFile(o: { defaultName: string; kind: 'png' | 'svg' | 'json'; data: Uint8Array }): Promise<{ filePath: string } | null>;
  exportPdf(o: { defaultName: string; svg: string; width: number; height: number }): Promise<{ filePath: string } | null>;
  importDialog(): Promise<{ filePath: string; content: string } | null>;
  samplePath(): Promise<string>;
}

export interface ApiStatus { enabled: boolean; running: boolean; port: number; url: string; token: string; configPath: string; error: string | null }

declare global {
  interface Window {
    hitonexo: HitoNexoBridge;
  }
}

export const bridge = (): HitoNexoBridge => window.hitonexo;

export function fileName(path: string | null): string {
  if (!path) return 'Sin título.hitonexo';
  return path.split(/[\\/]/).pop()!;
}

function suggestedName(): string {
  const s = store.get();
  if (s.filePath) return fileName(s.filePath);
  const base = (s.doc.project.name || 'Proyecto').replace(/[<>:"/\\|?*]+/g, '').trim() || 'Proyecto';
  return `${base}.hitonexo`;
}

let busy = false;

/** Devuelve true si se puede descartar el documento actual (guardado, descartado o sin cambios). */
export async function confirmDiscard(): Promise<boolean> {
  if (!isDirty()) return true;
  const answer = await bridge().askUnsaved(fileName(store.get().filePath));
  if (answer === 'cancel') return false;
  if (answer === 'discard') return true;
  return save();
}

export async function save(): Promise<boolean> {
  const s = store.get();
  if (!s.filePath) return saveAs();
  try {
    const content = serializeProject(s.doc, bridge().version);
    const res = await bridge().save(s.filePath, content);
    markSaved(res.filePath);
    toast(`Guardado en ${fileName(res.filePath)}`);
    return true;
  } catch (e) {
    toast(`No se pudo guardar: ${(e as Error).message}`, 'error');
    return false;
  }
}

export async function saveAs(): Promise<boolean> {
  const s = store.get();
  try {
    const content = serializeProject(s.doc, bridge().version);
    const res = await bridge().saveAs(suggestedName(), content);
    if (!res) return false;
    markSaved(res.filePath);
    toast(`Guardado en ${fileName(res.filePath)}`);
    return true;
  } catch (e) {
    toast(`No se pudo guardar: ${(e as Error).message}`, 'error');
    return false;
  }
}

export async function newFile() {
  if (busy) return;
  busy = true;
  try {
    if (await confirmDiscard()) loadDoc(newProject(), null);
  } finally {
    busy = false;
  }
}

function loadContent(filePath: string, content: string): boolean {
  try {
    const doc = parseProject(content);
    loadDoc(doc, filePath);
    toast(`Abierto ${fileName(filePath)}`);
    return true;
  } catch (e) {
    const msg = e instanceof FormatError ? e.message : (e as Error).message;
    toast(`No se pudo abrir ${fileName(filePath)}. ${msg}`, 'error');
    return false;
  }
}

export async function openFile() {
  if (busy) return;
  busy = true;
  try {
    if (!(await confirmDiscard())) return;
    const res = await bridge().openDialog();
    if (res) loadContent(res.filePath, res.content);
  } catch (e) {
    toast(`No se pudo abrir el archivo: ${(e as Error).message}`, 'error');
  } finally {
    busy = false;
  }
}

/** Abre una ruta concreta (doble clic en un .hitonexo o segunda instancia). */
export async function openPath(filePath: string) {
  if (busy) return;
  busy = true;
  try {
    if (!(await confirmDiscard())) return;
    const res = await bridge().readFile(filePath);
    loadContent(res.filePath, res.content);
  } catch (e) {
    toast(`No se pudo abrir ${fileName(filePath)}: ${(e as Error).message}`, 'error');
  } finally {
    busy = false;
  }
}

/** Abre el proyecto de ejemplo como copia sin título (al guardar se pide dónde). */
export async function openSample() {
  if (busy) return;
  busy = true;
  try {
    if (!(await confirmDiscard())) return;
    const res = await bridge().readFile(await bridge().samplePath());
    loadDoc(parseProject(res.content), null);
    toast('Proyecto de ejemplo abierto. Usa «Guardar como» para guardar tu copia.');
  } catch (e) {
    toast(`No se pudo abrir el ejemplo: ${(e as Error).message}`, 'error');
  } finally {
    busy = false;
  }
}

export async function requestClose() {
  if (busy) return;
  busy = true;
  try {
    if (await confirmDiscard()) {
      await bridge().clearRecovery();
      bridge().confirmClose();
    }
    // Si el usuario cancela, la ventana y el proyecto siguen abiertos tal cual.
  } finally {
    busy = false;
  }
}
