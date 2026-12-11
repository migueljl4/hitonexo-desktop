// Conversión de datos estructurados (lo que envía un asistente de IA para crear o sustituir un
// tablero) en un lote de operaciones validadas por el motor de ops.ts.
import { Board, BoardType } from './types';
import { BoardOp, OpError } from './ops';
import { LAYOUT_DIRECTIONS, LayoutDirection } from './layout';
import { newNodeMapBoard, newRoadmapBoard } from './format';
import { applyBoardOps } from './ops';

export interface StructuredBoard {
  type: BoardType;
  name: string;
  // Hoja de ruta
  phases?: any[];
  items?: any[];
  tasks?: any[];
  milestones?: any[];
  dependencies?: any[];
  // Mapa de nodos
  nodes?: any[];
  edges?: any[];
  groups?: any[];
  /** true / dirección ("LR", "TB"…) para distribuir; por defecto, se distribuye si algún nodo no trae x/y. */
  layout?: boolean | LayoutDirection;
}

export interface InputError {
  path: string;
  code: OpError['code'] | 'INVALID_INPUT';
  message: string;
}

const omit = (o: any, keys: string[]) => {
  const r = { ...o };
  for (const k of keys) delete r[k];
  return r;
};

/** Traduce la entrada a operaciones, guardando de qué ruta de la entrada sale cada una. */
export function structuredToOps(input: StructuredBoard): { ops: BoardOp[]; paths: string[]; errors: InputError[] } {
  const ops: BoardOp[] = [];
  const paths: string[] = [];
  const errors: InputError[] = [];
  const push = (op: BoardOp, path: string) => (ops.push(op), paths.push(path));
  const list = (key: string): any[] => {
    const v = (input as any)[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      errors.push({ path: key, code: 'INVALID_INPUT', message: `"${key}" debe ser una lista.` });
      return [];
    }
    return v;
  };
  const obj = (v: any, path: string) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      errors.push({ path, code: 'INVALID_INPUT', message: `${path} debe ser un objeto.` });
      return false;
    }
    return true;
  };

  if (input.type === 'roadmap') {
    list('phases').forEach((p, i) => obj(p, `phases[${i}]`) && push({ op: 'add_phase', ...omit(p, ['op', 'collapsed']) } as BoardOp, `phases[${i}]`));
    const addItem = (it: any, path: string, forced?: 'task' | 'milestone') => {
      if (!obj(it, path)) return;
      const kind = forced ?? (it.kind === 'milestone' ? 'milestone' : 'task');
      const rest = omit(it, ['op', 'kind']);
      if (kind === 'milestone') {
        const date = rest.date ?? rest.start ?? rest.end;
        push({ op: 'add_milestone', ...omit(rest, ['start', 'end']), date } as BoardOp, path);
      } else push({ op: 'add_task', ...rest } as BoardOp, path);
    };
    list('items').forEach((it, i) => addItem(it, `items[${i}]`));
    list('tasks').forEach((it, i) => addItem(it, `tasks[${i}]`, 'task'));
    list('milestones').forEach((it, i) => addItem(it, `milestones[${i}]`, 'milestone'));
    list('dependencies').forEach((d, i) => obj(d, `dependencies[${i}]`) && push({ op: 'add_dependency', id: d.id, from: d.from, to: d.to } as BoardOp, `dependencies[${i}]`));
    for (const k of ['nodes', 'edges', 'groups']) if ((input as any)[k]?.length) errors.push({ path: k, code: 'INVALID_INPUT', message: `"${k}" solo se usa en mapas de nodos (type: "nodemap").` });
  } else if (input.type === 'nodemap') {
    list('groups').forEach((g, i) => obj(g, `groups[${i}]`) && push({ op: 'add_group', ...omit(g, ['op', 'nodeIds']) } as BoardOp, `groups[${i}]`));
    let unplaced = false;
    list('nodes').forEach((n, i) => {
      if (!obj(n, `nodes[${i}]`)) return;
      if (typeof n.x !== 'number' || typeof n.y !== 'number') unplaced = true;
      push({ op: 'add_node', ...omit(n, ['op']) } as BoardOp, `nodes[${i}]`);
    });
    list('edges').forEach((e, i) => obj(e, `edges[${i}]`) && push({ op: 'add_edge', ...omit(e, ['op']) } as BoardOp, `edges[${i}]`));
    const layout = input.layout;
    if (layout !== undefined && layout !== true && layout !== false && !LAYOUT_DIRECTIONS.includes(layout))
      errors.push({ path: 'layout', code: 'INVALID_INPUT', message: `"layout" debe ser true, false o una dirección (${LAYOUT_DIRECTIONS.join(', ')}).` });
    else if (layout === true || typeof layout === 'string' || (layout === undefined && unplaced))
      push({ op: 'auto_layout', direction: typeof layout === 'string' ? layout : 'LR' }, 'layout');
    for (const k of ['phases', 'items', 'tasks', 'milestones', 'dependencies'])
      if ((input as any)[k]?.length) errors.push({ path: k, code: 'INVALID_INPUT', message: `"${k}" solo se usa en hojas de ruta (type: "roadmap").` });
  } else {
    errors.push({ path: 'type', code: 'INVALID_INPUT', message: '"type" debe ser "roadmap" o "nodemap".' });
  }
  return { ops, paths, errors };
}

/**
 * Construye un tablero completo a partir de datos estructurados. Si se indica `id`, el
 * tablero conserva ese identificador (para sustituir uno existente).
 */
export function buildBoard(input: StructuredBoard, id?: string): { ok: true; board: Board; created: string[] } | { ok: false; errors: InputError[] } {
  if (!input || typeof input !== 'object') return { ok: false, errors: [{ path: '', code: 'INVALID_INPUT', message: 'El cuerpo debe ser un objeto JSON.' }] };
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 200) : '';
  const errs: InputError[] = [];
  if (!name) errs.push({ path: 'name', code: 'INVALID_INPUT', message: '"name" es obligatorio.' });
  const { ops, paths, errors } = structuredToOps(input);
  errs.push(...errors);
  if (errs.length) return { ok: false, errors: errs };
  const empty = input.type === 'roadmap' ? newRoadmapBoard(name) : newNodeMapBoard(name);
  if (id) empty.id = id;
  const res = applyBoardOps(empty as Board, ops);
  if (!res.ok) return { ok: false, errors: res.errors.map((e) => ({ path: paths[e.index] ?? '', code: e.code, message: e.message })) };
  return { ok: true, board: res.board, created: res.created };
}
