// Atiende las peticiones de la API local (las reenvía el proceso principal). Cada lote de la IA
// se valida completo y se aplica como UN paso de deshacer, visible al momento en pantalla.
import { Board } from '../model/types';
import { applyBoardOps, ALL_OPS, BoardOp } from '../model/ops';
import { buildBoard, StructuredBoard } from '../model/structured';
import { LAYOUT_DIRECTIONS } from '../model/layout';
import { askConfirm, commitDoc, isDirty, isPreviewing, setActiveBoard, setScreen, store, toast } from './store';

export interface ApiRequest { id: number; method: string; params: any }
export interface ApiReply { status: number; body: unknown }

const err = (status: number, code: string, message: string, extra: Record<string, unknown> = {}): ApiReply => ({ status, body: { error: { code, message, ...extra } } });

function summary(b: Board) {
  return b.type === 'nodemap'
    ? { id: b.id, type: b.type, name: b.name, revision: b.revision, counts: { nodes: b.nodes.length, edges: b.edges.length, groups: b.groups.length } }
    : { id: b.id, type: b.type, name: b.name, revision: b.revision, counts: { phases: b.phases.length, items: b.items.length, dependencies: b.dependencies.length } };
}

function findBoard(id: unknown): Board | undefined {
  return store.get().doc.boards.find((b) => b.id === id);
}

/** Espera a que el usuario termine un arrastre en curso antes de tocar el documento. */
async function waitIdle(): Promise<boolean> {
  for (let i = 0; i < 100 && isPreviewing(); i++) await new Promise((r) => setTimeout(r, 100));
  return !isPreviewing();
}

function checkRevision(board: Board, base: unknown, required: boolean): ApiReply | null {
  if (base === undefined || base === null) {
    return required ? err(400, 'MISSING_BASE_REVISION', `Falta "baseRevision". Lee el tablero (GET /v1/boards/${board.id}) y envía su "revision" actual.`, { currentRevision: board.revision }) : null;
  }
  if (!Number.isInteger(base)) return err(400, 'INVALID_INPUT', '"baseRevision" debe ser un entero.');
  if (base !== board.revision)
    return err(409, 'STALE_REVISION', `El tablero «${board.name}» ha cambiado desde la revisión ${base} (ahora es la ${board.revision}). Vuelve a leerlo y repite el lote sobre la versión actual.`, {
      baseRevision: base,
      currentRevision: board.revision,
    });
  return null;
}

function aiLabel(label: unknown, fallback: string) {
  const l = typeof label === 'string' && label.trim() ? label.trim().slice(0, 80) : fallback;
  return `IA: ${l}`;
}

function commit(label: string, boards: Board[], activate?: string) {
  const s = store.get();
  commitDoc(label, { ...s.doc, boards }, activate ? { activeBoardId: activate, selection: [] } : {});
  if (activate) setActiveBoard(activate);
  toast(`${label} · Ctrl+Z para deshacer`);
}

const MUTATING = new Set(['createBoard', 'applyBatch', 'layout', 'replaceBoard', 'deleteBoard']);

export async function handleApi(req: ApiRequest): Promise<ApiReply> {
  if (store.get().screen !== 'editor' && MUTATING.has(req.method)) {
    // En la pantalla de inicio no hay proyecto a la vista. Si hay una sesión por recuperar, no se
    // toca nada; si no, la IA trabaja en un proyecto nuevo que pasa a verse en pantalla.
    if (store.get().screen === 'loading') return err(409, 'NO_PROJECT', 'HitoNexo todavía se está abriendo. Reintenta en unos segundos.');
    if (store.get().pendingRecovery)
      return err(409, 'NO_PROJECT', 'HitoNexo está en la pantalla de inicio con una sesión pendiente de recuperar. Pide al usuario que la recupere o la descarte, o que abra un proyecto, y vuelve a intentarlo.');
    setScreen('editor');
  }
  const p = req.params ?? {};
  const s = store.get();
  switch (req.method) {
    case 'getProject':
      return {
        status: 200,
        body: {
          project: s.doc.project,
          filePath: s.filePath,
          dirty: isDirty(s),
          activeBoardId: s.activeBoardId,
          boards: s.doc.boards.map(summary),
        },
      };

    case 'getBoard': {
      const b = findBoard(p.boardId);
      if (!b) return err(404, 'BOARD_NOT_FOUND', `El tablero "${p.boardId}" no existe en el proyecto abierto.`);
      return { status: 200, body: { board: b } };
    }

    case 'getSchema':
      return { status: 200, body: { operations: ALL_OPS, layoutDirections: LAYOUT_DIRECTIONS, statuses: ['todo', 'in_progress', 'done', 'blocked'], shapes: ['rect', 'rounded', 'ellipse', 'diamond'] } };

    case 'createBoard': {
      if (!(await waitIdle())) return err(409, 'BUSY', 'El usuario está arrastrando un elemento. Reintenta en unos segundos.');
      const built = buildBoard(p.input as StructuredBoard);
      if (!built.ok) return err(422, 'VALIDATION_FAILED', 'El tablero no se ha creado: corrige los errores y repite la petición.', { errors: built.errors });
      const label = aiLabel(p.input?.label, `crear «${built.board.name}»`);
      commit(label, [...store.get().doc.boards, built.board], built.board.id);
      return { status: 201, body: { board: summary(built.board), created: built.created } };
    }

    case 'applyBatch': {
      if (!(await waitIdle())) return err(409, 'BUSY', 'El usuario está arrastrando un elemento. Reintenta en unos segundos.');
      const b = findBoard(p.boardId);
      if (!b) return err(404, 'BOARD_NOT_FOUND', `El tablero "${p.boardId}" no existe en el proyecto abierto.`);
      const ops = p.body?.operations;
      if (!Array.isArray(ops) || !ops.length) return err(400, 'INVALID_INPUT', '"operations" debe ser una lista no vacía.');
      if (ops.length > 2000) return err(413, 'BATCH_TOO_LARGE', 'Un lote admite como máximo 2000 operaciones.');
      const stale = checkRevision(b, p.body?.baseRevision, true);
      if (stale) return stale;
      const res = applyBoardOps(b, ops as BoardOp[]);
      if (!res.ok) return err(422, 'VALIDATION_FAILED', `El lote no se ha aplicado (${res.errors.length} errores). No se ha cambiado nada.`, { errors: res.errors });
      const label = aiLabel(p.body?.label, `${ops.length} ${ops.length === 1 ? 'cambio' : 'cambios'} en «${b.name}»`);
      const boards = store.get().doc.boards.map((x) => (x.id === b.id ? res.board : x));
      commit(label, boards, b.id);
      return { status: 200, body: { boardId: b.id, revision: findBoard(b.id)!.revision, created: res.created } };
    }

    case 'layout': {
      if (!(await waitIdle())) return err(409, 'BUSY', 'El usuario está arrastrando un elemento. Reintenta en unos segundos.');
      const b = findBoard(p.boardId);
      if (!b) return err(404, 'BOARD_NOT_FOUND', `El tablero "${p.boardId}" no existe en el proyecto abierto.`);
      if (b.type !== 'nodemap') return err(422, 'WRONG_BOARD_TYPE', 'La distribución automática solo se aplica a mapas de nodos.');
      const stale = checkRevision(b, p.body?.baseRevision, false);
      if (stale) return stale;
      const res = applyBoardOps(b, [{ op: 'auto_layout', direction: p.body?.direction ?? 'LR', nodeIds: p.body?.nodeIds }]);
      if (!res.ok) return err(422, 'VALIDATION_FAILED', res.errors[0].message, { errors: res.errors });
      commit(aiLabel(undefined, `distribuir «${b.name}»`), store.get().doc.boards.map((x) => (x.id === b.id ? res.board : x)), b.id);
      return { status: 200, body: { boardId: b.id, revision: findBoard(b.id)!.revision } };
    }

    case 'replaceBoard': {
      const b = findBoard(p.boardId);
      if (!b) return err(404, 'BOARD_NOT_FOUND', `El tablero "${p.boardId}" no existe en el proyecto abierto.`);
      const stale = checkRevision(b, p.body?.baseRevision, true);
      if (stale) return stale;
      const input = { type: b.type, ...p.body } as StructuredBoard;
      if (input.type !== b.type) return err(422, 'WRONG_BOARD_TYPE', `No se puede cambiar el tipo del tablero (${b.type}).`);
      const built = buildBoard(input, b.id);
      if (!built.ok) return err(422, 'VALIDATION_FAILED', 'El tablero no se ha sustituido: corrige los errores y repite la petición.', { errors: built.errors });
      setActiveBoard(b.id);
      const ok = await askConfirm({
        title: 'Un asistente quiere sustituir un tablero',
        message: `El asistente de IA conectado quiere sustituir todo el contenido de «${b.name}» por un tablero nuevo «${built.board.name}». Podrás deshacerlo con Ctrl+Z.`,
        confirmLabel: 'Sustituir',
        cancelLabel: 'Rechazar',
        danger: true,
      });
      if (!ok) return err(403, 'USER_DECLINED', 'El usuario ha rechazado sustituir el tablero.');
      const cur = findBoard(b.id);
      if (!cur || cur.revision !== b.revision) return err(409, 'STALE_REVISION', 'El tablero cambió mientras se esperaba la confirmación. Vuelve a leerlo.', { currentRevision: cur?.revision });
      const replaced = { ...built.board, revision: b.revision + 1 };
      commit(aiLabel(p.body?.label, `sustituir «${b.name}»`), store.get().doc.boards.map((x) => (x.id === b.id ? replaced : x)), b.id);
      return { status: 200, body: { board: summary(findBoard(b.id)!) } };
    }

    case 'deleteBoard': {
      const b = findBoard(p.boardId);
      if (!b) return err(404, 'BOARD_NOT_FOUND', `El tablero "${p.boardId}" no existe en el proyecto abierto.`);
      const stale = checkRevision(b, p.body?.baseRevision, false);
      if (stale) return stale;
      if (store.get().doc.boards.length === 1) return err(409, 'LAST_BOARD', 'No se puede eliminar el único tablero del proyecto.');
      setActiveBoard(b.id);
      const ok = await askConfirm({
        title: 'Un asistente quiere eliminar un tablero',
        message: `El asistente de IA conectado quiere eliminar el tablero «${b.name}». Podrás recuperarlo con Ctrl+Z.`,
        confirmLabel: 'Eliminar',
        cancelLabel: 'Rechazar',
        danger: true,
      });
      if (!ok) return err(403, 'USER_DECLINED', 'El usuario ha rechazado eliminar el tablero.');
      const boards = store.get().doc.boards.filter((x) => x.id !== b.id);
      if (!boards.length) return err(409, 'LAST_BOARD', 'No se puede eliminar el único tablero del proyecto.');
      commit(aiLabel(undefined, `eliminar «${b.name}»`), boards, boards[0].id);
      return { status: 200, body: { deleted: b.id } };
    }

    default:
      return err(404, 'UNKNOWN_METHOD', `Método desconocido: ${req.method}`);
  }
}
