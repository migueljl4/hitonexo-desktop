// Estado de la aplicación: proyecto abierto, tablero activo, selección e historial de deshacer.
import { useSyncExternalStore } from 'react';
import { Board, ProjectDoc } from '../model/types';
import { applyBoardOps, ApplyResult, BoardOp, elementIds } from '../model/ops';
import { newNodeMapBoard, newProject, newRoadmapBoard } from '../model/format';

export interface HistoryEntry {
  label: string;
  before: ProjectDoc;
  after: ProjectDoc;
  /** Ediciones consecutivas con la misma clave (p. ej. escribir en un campo) se agrupan en un paso. */
  coalesceKey?: string;
  at: number;
}

export interface Toast { id: number; text: string; kind: 'info' | 'error' }

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

export interface RecoveryInfo { filePath: string | null; content: string; savedAt: string }

/** loading: arrancando · start: pantalla de inicio (sin proyecto abierto) · editor: proyecto abierto. */
export type Screen = 'loading' | 'start' | 'editor';

export interface AppState {
  screen: Screen;
  /** Sesión de un cierre inesperado que el usuario todavía no ha recuperado ni descartado. */
  pendingRecovery: RecoveryInfo | null;
  doc: ProjectDoc;
  filePath: string | null;
  activeBoardId: string;
  selection: string[];
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Entrada del historial que coincide con lo guardado en disco (null = documento recién creado o abierto). */
  savedMarker: HistoryEntry | null;
  toasts: Toast[];
  confirm: ConfirmRequest | null;
  search: SearchState;
  dialog: 'ai' | null;
}

export interface SearchState { open: boolean; query: string; hits: string[]; current: number }
const NO_SEARCH: SearchState = { open: false, query: '', hits: [], current: 0 };

const HISTORY_LIMIT = 300;
const COALESCE_MS = 1500;

let state: AppState = initialState(newProject(), null);
const listeners = new Set<() => void>();

function initialState(doc: ProjectDoc, filePath: string | null): AppState {
  return {
    screen: 'loading',
    pendingRecovery: null,
    doc,
    filePath,
    activeBoardId: doc.boards[0]?.id ?? '',
    selection: [],
    past: [],
    future: [],
    savedMarker: null,
    toasts: [],
    confirm: null,
    search: NO_SEARCH,
    dialog: null,
  };
}

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const store = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(state));
}

export const isDirty = (s: AppState = state) => (s.past[s.past.length - 1] ?? null) !== s.savedMarker;
export const activeBoard = (s: AppState = state): Board | undefined => s.doc.boards.find((b) => b.id === s.activeBoardId);

function replaceBoard(doc: ProjectDoc, board: Board): ProjectDoc {
  return { ...doc, boards: doc.boards.map((b) => (b.id === board.id ? board : b)) };
}

/** Sube la revisión de cada tablero que cambia respecto al documento actual. */
function bumpRevisions(from: ProjectDoc, to: ProjectDoc): ProjectDoc {
  const prev = new Map(from.boards.map((b) => [b.id, b]));
  let changed = false;
  const boards = to.boards.map((b) => {
    const p = prev.get(b.id);
    if (p && p !== b && b.revision <= p.revision) {
      changed = true;
      return { ...b, revision: p.revision + 1 };
    }
    return b;
  });
  return changed ? { ...to, boards } : to;
}

function pushHistory(label: string, before: ProjectDoc, after: ProjectDoc, coalesceKey?: string): Partial<AppState> {
  const top = state.past[state.past.length - 1];
  const now = Date.now();
  if (coalesceKey && top && top.coalesceKey === coalesceKey && now - top.at < COALESCE_MS && top !== state.savedMarker && state.future.length === 0) {
    const merged: HistoryEntry = { ...top, after, at: now };
    return { past: [...state.past.slice(0, -1), merged], future: [] };
  }
  const entry: HistoryEntry = { label, before, after, coalesceKey, at: now };
  const past = [...state.past, entry];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}

/** Cambia el documento registrando un paso de deshacer. */
export function commitDoc(label: string, next: ProjectDoc, extra: Partial<AppState> = {}, coalesceKey?: string) {
  const before = state.doc;
  const after = bumpRevisions(before, next);
  set({ doc: after, ...pushHistory(label, before, after, coalesceKey), ...extra });
}

/** Aplica operaciones al tablero indicado como un único paso de deshacer. */
export function applyOps(boardId: string, ops: BoardOp[], label: string, opts: { coalesceKey?: string; select?: 'created' } = {}): ApplyResult {
  const board = state.doc.boards.find((b) => b.id === boardId);
  if (!board) return { ok: false, errors: [{ index: -1, op: '', code: 'UNKNOWN_REFERENCE', message: `El tablero "${boardId}" no existe.` }] };
  const res = applyBoardOps(board, ops);
  if (res.ok && ops.length) {
    const sel = opts.select === 'created' ? { selection: res.created.filter((id) => !id.startsWith('dep_') && !id.startsWith('edg_')) } : {};
    commitDoc(label, replaceBoard(state.doc, res.board), boardId === state.activeBoardId ? sanitizeSelection(res.board, sel) : {}, opts.coalesceKey);
  } else if (!res.ok) {
    console.warn('Operaciones rechazadas', res.errors);
  }
  return res;
}

/** Sustituye o añade un tablero completo (un paso de deshacer). */
export function putBoard(board: Board, label: string, activate = false) {
  const exists = state.doc.boards.some((b) => b.id === board.id);
  const doc = exists ? replaceBoard(state.doc, board) : { ...state.doc, boards: [...state.doc.boards, board] };
  commitDoc(label, doc, activate ? { activeBoardId: board.id, selection: [] } : {});
}

function sanitizeSelection(board: Board, extra: Partial<AppState>): Partial<AppState> {
  const sel = extra.selection ?? state.selection;
  const valid = new Set(elementIds(board));
  return { ...extra, selection: sel.filter((id) => valid.has(id)) };
}

// --- Vista previa sin historial (arrastres) -------------------------------------------------

let previewBase: ProjectDoc | null = null;

export const isPreviewing = () => previewBase !== null;

export function previewBoard(board: Board) {
  if (!previewBase) previewBase = state.doc;
  set({ doc: replaceBoard(state.doc, board) });
}

export function commitPreview(label: string) {
  if (!previewBase) return;
  const before = previewBase;
  previewBase = null;
  if (before === state.doc) return;
  const after = bumpRevisions(before, state.doc);
  set({ doc: after, ...pushHistory(label, before, after) });
}

export function cancelPreview() {
  if (!previewBase) return;
  const before = previewBase;
  previewBase = null;
  set({ doc: before });
}

// --- Deshacer / rehacer -----------------------------------------------------------------------

function restore(target: ProjectDoc): Partial<AppState> {
  const doc = bumpRevisions(state.doc, target);
  const activeBoardId = doc.boards.some((b) => b.id === state.activeBoardId) ? state.activeBoardId : doc.boards[0]?.id ?? '';
  const board = doc.boards.find((b) => b.id === activeBoardId);
  const selection = board ? sanitizeSelection(board, {}).selection ?? [] : [];
  return { doc, activeBoardId, selection };
}

export function undo() {
  const entry = state.past[state.past.length - 1];
  if (!entry) return;
  set({ ...restore(entry.before), past: state.past.slice(0, -1), future: [entry, ...state.future] });
  toast(`Deshecho: ${entry.label}`);
}

export function redo() {
  const entry = state.future[0];
  if (!entry) return;
  set({ ...restore(entry.after), past: [...state.past, entry], future: state.future.slice(1) });
  toast(`Rehecho: ${entry.label}`);
}

// --- Proyecto y tableros ----------------------------------------------------------------------

/** Marcador para un documento recuperado: nunca coincide con el historial, así que cuenta como no guardado. */
const UNSAVED: HistoryEntry = { label: '', before: null as any, after: null as any, at: 0 };

export function setDialog(dialog: AppState['dialog']) {
  set({ dialog });
}

export function loadDoc(doc: ProjectDoc, filePath: string | null, opts: { dirty?: boolean; screen?: Screen } = {}) {
  const { toasts, dialog, pendingRecovery } = state;
  state = initialState(doc, filePath);
  if (opts.dirty) state.savedMarker = UNSAVED;
  set({ toasts, dialog, pendingRecovery, screen: opts.screen ?? 'editor' });
}

export function setScreen(screen: Screen) {
  if (screen !== state.screen) set({ screen });
}

export function setPendingRecovery(pendingRecovery: RecoveryInfo | null) {
  set({ pendingRecovery });
}

export function markSaved(filePath: string) {
  set({ filePath, savedMarker: state.past[state.past.length - 1] ?? null });
}

export function setActiveBoard(id: string) {
  if (id !== state.activeBoardId) {
    set({ activeBoardId: id, selection: [] });
    if (state.search.open) setSearchQuery(state.search.query);
  }
}

// --- Búsqueda ------------------------------------------------------------------------------

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function searchBoard(board: Board, query: string): string[] {
  const q = norm(query.trim());
  if (!q) return [];
  const m = (...texts: string[]) => texts.some((t) => norm(t).includes(q));
  if (board.type === 'nodemap') {
    return [
      ...board.nodes.filter((n) => m(n.label, n.text)).map((n) => n.id),
      ...board.groups.filter((g) => m(g.label)).map((g) => g.id),
      ...board.edges.filter((e) => m(e.label)).map((e) => e.id),
    ];
  }
  return [...board.phases.filter((p) => m(p.name)).map((p) => p.id), ...board.items.filter((i) => m(i.name, i.owner, i.notes)).map((i) => i.id)];
}

/** La vista activa registra aquí cómo centrar un elemento en pantalla. */
export const revealHooks = { reveal: (_id: string) => {} };

export function openSearch() {
  set({ search: { ...state.search, open: true } });
}
export function closeSearch() {
  set({ search: NO_SEARCH });
}
export function setSearchQuery(query: string) {
  const b = activeBoard();
  const hits = b ? searchBoard(b, query) : [];
  set({ search: { open: true, query, hits, current: 0 } });
  if (hits.length) focusHit(0);
}
export function stepSearch(dir: 1 | -1) {
  const { hits, current } = state.search;
  if (!hits.length) return;
  focusHit((current + dir + hits.length) % hits.length);
}
function focusHit(i: number) {
  const id = state.search.hits[i];
  set({ search: { ...state.search, current: i }, selection: [id] });
  revealHooks.reveal(id);
}

export function setSelection(ids: string[]) {
  set({ selection: ids });
}

export function addNodeMapBoard() {
  const n = state.doc.boards.filter((b) => b.type === 'nodemap').length + 1;
  const board = newNodeMapBoard(`Mapa ${n}`);
  commitDoc('Añadir tablero', { ...state.doc, boards: [...state.doc.boards, board] }, { activeBoardId: board.id, selection: [] });
}

export function addRoadmapBoard() {
  const n = state.doc.boards.filter((b) => b.type === 'roadmap').length + 1;
  const board = newRoadmapBoard(n === 1 ? 'Hoja de ruta' : `Hoja de ruta ${n}`);
  commitDoc('Añadir tablero', { ...state.doc, boards: [...state.doc.boards, board] }, { activeBoardId: board.id, selection: [] });
}

export function renameBoard(id: string, name: string) {
  const b = state.doc.boards.find((x) => x.id === id);
  if (!b || !name.trim() || b.name === name.trim()) return;
  commitDoc('Renombrar tablero', replaceBoard(state.doc, { ...b, name: name.trim() }));
}

export async function deleteBoard(id: string) {
  const b = state.doc.boards.find((x) => x.id === id);
  if (!b) return;
  if (state.doc.boards.length === 1) return toast('Un proyecto necesita al menos un tablero.', 'error');
  const ok = await askConfirm({
    title: 'Eliminar tablero',
    message: `¿Eliminar el tablero «${b.name}»? Puedes recuperarlo con Deshacer.`,
    confirmLabel: 'Eliminar',
    danger: true,
  });
  if (!ok) return;
  const boards = state.doc.boards.filter((x) => x.id !== id);
  commitDoc('Eliminar tablero', { ...state.doc, boards }, { activeBoardId: state.activeBoardId === id ? boards[0].id : state.activeBoardId, selection: [] });
}

// --- Avisos y confirmaciones -----------------------------------------------------------------

let toastSeq = 0;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const t = { id: ++toastSeq, text, kind };
  set({ toasts: [...state.toasts.slice(-3), t] });
  setTimeout(() => set({ toasts: state.toasts.filter((x) => x.id !== t.id) }), kind === 'error' ? 7000 : 2600);
}

let confirmQueue: Promise<unknown> = Promise.resolve();

/** Muestra una confirmación en la app. Si ya hay una abierta, espera su turno. */
export function askConfirm(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  const p = confirmQueue.then(
    () =>
      new Promise<boolean>((resolve) => {
        set({
          confirm: {
            ...req,
            resolve: (ok) => {
              set({ confirm: null });
              resolve(ok);
            },
          },
        });
      }),
  );
  confirmQueue = p.catch(() => {});
  return p;
}
