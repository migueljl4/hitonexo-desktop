// Motor de operaciones por lotes sobre un tablero. Todas las ediciones (manuales y las de la
// API para asistentes de IA) pasan por aquí: el lote se valida entero y, si alguna operación
// falla, no se aplica ninguna. Ver docs/API.md para la referencia de operaciones.
import {
  Board, Dependency, EdgeArrow, EdgeStyle, ITEM_STATUSES, MapEdge, MapGroup, MapNode, NODE_SHAPES,
  NodeMapBoard, NodeShape, PALETTE, Phase, RoadmapBoard, RoadmapItem,
} from './types';
import { clone, dateToDay, isColor, isValidDate, isValidId, newId, IdPrefix } from './util';
import { computeLayout, LAYOUT_DIRECTIONS, LayoutDirection } from './layout';

export type NodeFields = Partial<Omit<MapNode, 'id'>>;
export type EdgeFields = Partial<Omit<MapEdge, 'id'>>;
export type ItemFields = Partial<Omit<RoadmapItem, 'id' | 'kind'>> & { date?: string };

export type MapOp =
  | ({ op: 'add_node'; id?: string } & NodeFields)
  | ({ op: 'update_node'; id: string } & NodeFields)
  | { op: 'delete_node'; id: string }
  | ({ op: 'add_edge'; id?: string; from: string; to: string } & EdgeFields)
  | ({ op: 'update_edge'; id: string } & EdgeFields)
  | { op: 'delete_edge'; id: string }
  | { op: 'add_group'; id?: string; label?: string; color?: string; nodeIds?: string[] }
  | { op: 'update_group'; id: string; label?: string; color?: string }
  | { op: 'delete_group'; id: string }
  | { op: 'set_group'; nodeIds: string[]; groupId: string | null }
  | { op: 'auto_layout'; direction?: LayoutDirection; nodeIds?: string[] };

export type RoadmapOp =
  | { op: 'add_phase'; id?: string; name: string; color?: string; index?: number }
  | { op: 'update_phase'; id: string; name?: string; color?: string; collapsed?: boolean }
  | { op: 'move_phase'; id: string; index: number }
  | { op: 'delete_phase'; id: string }
  | ({ op: 'add_task'; id?: string; name: string; start: string; end: string } & ItemFields)
  | ({ op: 'add_milestone'; id?: string; name: string; date: string } & ItemFields)
  | ({ op: 'update_item'; id: string } & ItemFields)
  | { op: 'move_item'; id: string; phaseId?: string | null; index?: number }
  | { op: 'delete_item'; id: string }
  | { op: 'add_dependency'; id?: string; from: string; to: string }
  | { op: 'delete_dependency'; id: string };

export type BoardOp = MapOp | RoadmapOp | { op: 'rename_board'; name: string };

export type OpErrorCode =
  | 'UNKNOWN_OP' | 'INVALID_FIELD' | 'DUPLICATE_ID' | 'UNKNOWN_REFERENCE' | 'INVALID_DATE' | 'DEPENDENCY_CYCLE' | 'WRONG_BOARD_TYPE';

export interface OpError {
  index: number;
  op: string;
  code: OpErrorCode;
  message: string;
}

export type ApplyResult<B extends Board = Board> =
  | { ok: true; board: B; created: string[] }
  | { ok: false; errors: OpError[] };

export const NODE_DEFAULTS = { width: 180, height: 72 };

const MAP_OPS = new Set(['add_node', 'update_node', 'delete_node', 'add_edge', 'update_edge', 'delete_edge', 'add_group', 'update_group', 'delete_group', 'set_group', 'auto_layout']);
const ROADMAP_OPS = new Set(['add_phase', 'update_phase', 'move_phase', 'delete_phase', 'add_task', 'add_milestone', 'update_item', 'move_item', 'delete_item', 'add_dependency', 'delete_dependency']);
export const ALL_OPS = [...MAP_OPS, ...ROADMAP_OPS, 'rename_board'];

const NODE_KEYS = ['label', 'text', 'x', 'y', 'width', 'height', 'color', 'shape', 'groupId'] as const;
const EDGE_KEYS = ['from', 'to', 'label', 'style', 'arrow'] as const;
const ITEM_KEYS = ['phaseId', 'name', 'status', 'progress', 'owner', 'notes', 'color'] as const;

function pick(o: any, keys: readonly string[]): any {
  const r: any = {};
  for (const k of keys) if (k in o && o[k] !== undefined) r[k] = o[k];
  return r;
}

type Err = (code: OpErrorCode, m: string) => void;

/** Ids ocupados en el tablero y generación de ids nuevos. */
class IdSpace {
  ids = new Set<string>();
  constructor(initial: string[]) {
    initial.forEach((i) => this.ids.add(i));
  }
  claim(o: any, prefix: IdPrefix, err: Err): string | null {
    if (o.id === undefined || o.id === null) {
      let id = newId(prefix);
      while (this.ids.has(id)) id = newId(prefix);
      this.ids.add(id);
      return id;
    }
    if (!isValidId(o.id)) return err('INVALID_FIELD', `Identificador no válido: ${JSON.stringify(o.id)}. Usa 1-64 caracteres A-Z, a-z, 0-9, "_", "-", "." o ":".`), null;
    if (this.ids.has(o.id)) return err('DUPLICATE_ID', `El identificador "${o.id}" ya existe.`), null;
    this.ids.add(o.id);
    return o.id;
  }
}

/** Aplica un lote de operaciones sobre una copia del tablero. No modifica el original. */
export function applyBoardOps<B extends Board>(board: B, ops: BoardOp[]): ApplyResult<B> {
  if (!Array.isArray(ops)) return { ok: false, errors: [{ index: -1, op: '', code: 'INVALID_FIELD', message: '"operations" debe ser una lista.' }] };
  const errors: OpError[] = [];
  const created: string[] = [];
  const b = clone(board) as Board;
  const ctx = b.type === 'nodemap' ? new MapCtx(b) : new RoadmapCtx(b);

  ops.forEach((o: any, index) => {
    const opName = o && typeof o === 'object' && typeof o.op === 'string' ? o.op : '';
    const err: Err = (code, message) => errors.push({ index, op: opName, code, message });
    if (!opName) return err('UNKNOWN_OP', 'Cada operación debe ser un objeto con un campo "op".');
    if (opName === 'rename_board') {
      if (typeof o.name !== 'string' || !o.name.trim()) return err('INVALID_FIELD', '"name" debe ser un texto no vacío.');
      b.name = o.name.trim().slice(0, 200);
      return;
    }
    const isMap = MAP_OPS.has(opName);
    const isRoad = ROADMAP_OPS.has(opName);
    if (!isMap && !isRoad) return err('UNKNOWN_OP', `Operación desconocida: "${opName}". Operaciones válidas: ${ALL_OPS.join(', ')}.`);
    if ((isMap && b.type !== 'nodemap') || (isRoad && b.type !== 'roadmap'))
      return err('WRONG_BOARD_TYPE', `"${opName}" no se puede usar en un tablero de tipo ${b.type === 'nodemap' ? 'mapa de nodos' : 'hoja de ruta'}.`);
    const before = errors.length;
    const id = ctx.apply(o, err);
    if (errors.length === before && id) created.push(id);
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, board: b as B, created };
}

/** Compatibilidad con la fase 1. */
export const applyMapOps = (board: NodeMapBoard, ops: BoardOp[]) => applyBoardOps(board, ops);

// --- Mapa de nodos ------------------------------------------------------------------------

class MapCtx {
  space: IdSpace;
  private autoCount = 0;
  private autoX = 0;
  private autoY = 0;
  constructor(public b: NodeMapBoard) {
    this.space = new IdSpace([b.id, ...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id), ...b.groups.map((g) => g.id)]);
  }
  node(id: unknown) {
    return this.b.nodes.find((n) => n.id === id);
  }
  edge(id: unknown) {
    return this.b.edges.find((e) => e.id === id);
  }
  group(id: unknown) {
    return this.b.groups.find((g) => g.id === id);
  }

  checkNode(o: any, err: Err) {
    for (const k of ['label', 'text'] as const) if (k in o && typeof o[k] !== 'string') err('INVALID_FIELD', `"${k}" debe ser texto.`);
    for (const k of ['x', 'y'] as const) if (k in o && !(typeof o[k] === 'number' && Number.isFinite(o[k]) && Math.abs(o[k]) < 1e7)) err('INVALID_FIELD', `"${k}" debe ser un número.`);
    if ('width' in o && !(typeof o.width === 'number' && o.width >= 40 && o.width <= 2000)) err('INVALID_FIELD', '"width" debe ser un número entre 40 y 2000.');
    if ('height' in o && !(typeof o.height === 'number' && o.height >= 30 && o.height <= 2000)) err('INVALID_FIELD', '"height" debe ser un número entre 30 y 2000.');
    if ('color' in o && !isColor(o.color)) err('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
    if ('shape' in o && !NODE_SHAPES.includes(o.shape)) err('INVALID_FIELD', `"shape" debe ser uno de: ${NODE_SHAPES.join(', ')}.`);
    if ('groupId' in o && o.groupId !== null && !this.group(o.groupId)) err('UNKNOWN_REFERENCE', `El grupo "${o.groupId}" no existe.`);
  }
  checkEdge(o: any, err: Err) {
    if ('from' in o && !this.node(o.from)) err('UNKNOWN_REFERENCE', `La conexión parte de un nodo inexistente ("${o.from}").`);
    if ('to' in o && !this.node(o.to)) err('UNKNOWN_REFERENCE', `La conexión apunta a un nodo inexistente ("${o.to}").`);
    if ('label' in o && typeof o.label !== 'string') err('INVALID_FIELD', '"label" debe ser texto.');
    if ('style' in o && !['solid', 'dashed'].includes(o.style)) err('INVALID_FIELD', '"style" debe ser "solid" o "dashed".');
    if ('arrow' in o && !['end', 'both', 'none'].includes(o.arrow)) err('INVALID_FIELD', '"arrow" debe ser "end", "both" o "none".');
  }

  /** Posición para un nodo sin coordenadas: columna nueva a la derecha de lo existente. */
  freeSpot(node: MapNode) {
    if (this.autoCount === 0) {
      const others = this.b.nodes;
      this.autoX = others.length ? Math.max(...others.map((n) => n.x + n.width)) + 120 : 0;
      this.autoY = others.length ? Math.min(...others.map((n) => n.y)) : 0;
    }
    const pos = { x: this.autoX, y: this.autoY };
    this.autoY += node.height + 40;
    this.autoCount++;
    return pos;
  }

  apply(o: any, err: Err): string | void {
    const b = this.b;
    let failed = false;
    const e: Err = (c, m) => ((failed = true), err(c, m));
    switch (o.op) {
      case 'add_node': {
        this.checkNode(o, e);
        if (failed) return;
        const id = this.space.claim(o, 'nod', e);
        if (!id) return;
        const node: MapNode = {
          id, label: 'Nuevo nodo', text: '', x: 0, y: 0, width: NODE_DEFAULTS.width, height: NODE_DEFAULTS.height,
          color: PALETTE[0], shape: 'rounded' as NodeShape, groupId: null, ...pick(o, NODE_KEYS),
        };
        if (!('x' in o) || !('y' in o)) Object.assign(node, this.freeSpot(node));
        b.nodes.push(node);
        return id;
      }
      case 'update_node': {
        const n = this.node(o.id);
        if (!n) return e('UNKNOWN_REFERENCE', `El nodo "${o.id}" no existe.`);
        this.checkNode(o, e);
        if (!failed) Object.assign(n, pick(o, NODE_KEYS));
        return;
      }
      case 'delete_node': {
        if (!this.node(o.id)) return e('UNKNOWN_REFERENCE', `El nodo "${o.id}" no existe.`);
        b.nodes = b.nodes.filter((n) => n.id !== o.id);
        for (const ed of b.edges) if (ed.from === o.id || ed.to === o.id) this.space.ids.delete(ed.id);
        b.edges = b.edges.filter((ed) => ed.from !== o.id && ed.to !== o.id);
        this.space.ids.delete(o.id);
        return;
      }
      case 'add_edge': {
        if (!('from' in o)) e('INVALID_FIELD', 'Falta "from".');
        if (!('to' in o)) e('INVALID_FIELD', 'Falta "to".');
        this.checkEdge(o, e);
        if (failed) return;
        const id = this.space.claim(o, 'edg', e);
        if (!id) return;
        const edge: MapEdge = { id, from: o.from, to: o.to, label: '', style: 'solid' as EdgeStyle, arrow: 'end' as EdgeArrow, ...pick(o, ['label', 'style', 'arrow']) };
        b.edges.push(edge);
        return id;
      }
      case 'update_edge': {
        const ed = this.edge(o.id);
        if (!ed) return e('UNKNOWN_REFERENCE', `La conexión "${o.id}" no existe.`);
        this.checkEdge(o, e);
        if (!failed) Object.assign(ed, pick(o, EDGE_KEYS));
        return;
      }
      case 'delete_edge': {
        if (!this.edge(o.id)) return e('UNKNOWN_REFERENCE', `La conexión "${o.id}" no existe.`);
        b.edges = b.edges.filter((ed) => ed.id !== o.id);
        this.space.ids.delete(o.id);
        return;
      }
      case 'add_group': {
        if ('label' in o && typeof o.label !== 'string') e('INVALID_FIELD', '"label" debe ser texto.');
        if ('color' in o && !isColor(o.color)) e('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
        const nodeIds: unknown[] = o.nodeIds ?? [];
        if (!Array.isArray(nodeIds)) e('INVALID_FIELD', '"nodeIds" debe ser una lista.');
        else for (const nid of nodeIds) if (!this.node(nid)) e('UNKNOWN_REFERENCE', `El nodo "${nid}" no existe.`);
        if (failed) return;
        const id = this.space.claim(o, 'grp', e);
        if (!id) return;
        const g: MapGroup = { id, label: o.label ?? 'Grupo', color: o.color ?? PALETTE[6] };
        b.groups.push(g);
        for (const nid of nodeIds) this.node(nid)!.groupId = id;
        return id;
      }
      case 'update_group': {
        const g = this.group(o.id);
        if (!g) return e('UNKNOWN_REFERENCE', `El grupo "${o.id}" no existe.`);
        if ('label' in o && typeof o.label !== 'string') e('INVALID_FIELD', '"label" debe ser texto.');
        if ('color' in o && !isColor(o.color)) e('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
        if (!failed) Object.assign(g, pick(o, ['label', 'color']));
        return;
      }
      case 'delete_group': {
        if (!this.group(o.id)) return e('UNKNOWN_REFERENCE', `El grupo "${o.id}" no existe.`);
        b.groups = b.groups.filter((g) => g.id !== o.id);
        for (const n of b.nodes) if (n.groupId === o.id) n.groupId = null;
        this.space.ids.delete(o.id);
        return;
      }
      case 'set_group': {
        if (!Array.isArray(o.nodeIds)) return e('INVALID_FIELD', '"nodeIds" debe ser una lista.');
        if (o.groupId !== null && !this.group(o.groupId)) e('UNKNOWN_REFERENCE', `El grupo "${o.groupId}" no existe.`);
        for (const nid of o.nodeIds) if (!this.node(nid)) e('UNKNOWN_REFERENCE', `El nodo "${nid}" no existe.`);
        if (failed) return;
        for (const nid of o.nodeIds) this.node(nid)!.groupId = o.groupId;
        return;
      }
      case 'auto_layout': {
        const dir = o.direction ?? 'LR';
        if (!LAYOUT_DIRECTIONS.includes(dir)) return e('INVALID_FIELD', `"direction" debe ser uno de: ${LAYOUT_DIRECTIONS.join(', ')}.`);
        if (o.nodeIds !== undefined) {
          if (!Array.isArray(o.nodeIds)) return e('INVALID_FIELD', '"nodeIds" debe ser una lista.');
          for (const nid of o.nodeIds) if (!this.node(nid)) e('UNKNOWN_REFERENCE', `El nodo "${nid}" no existe.`);
          if (failed) return;
        }
        const pos = computeLayout(b, dir, o.nodeIds);
        for (const n of b.nodes) {
          const p = pos.get(n.id);
          if (p) Object.assign(n, p);
        }
        return;
      }
    }
  }
}

// --- Hoja de ruta -------------------------------------------------------------------------

class RoadmapCtx {
  space: IdSpace;
  constructor(public b: RoadmapBoard) {
    this.space = new IdSpace([b.id, ...b.phases.map((p) => p.id), ...b.items.map((i) => i.id), ...b.dependencies.map((d) => d.id)]);
  }
  phase(id: unknown) {
    return this.b.phases.find((p) => p.id === id);
  }
  item(id: unknown) {
    return this.b.items.find((i) => i.id === id);
  }

  checkItem(o: any, err: Err) {
    for (const k of ['name', 'owner', 'notes'] as const) if (k in o && typeof o[k] !== 'string') err('INVALID_FIELD', `"${k}" debe ser texto.`);
    for (const k of ['start', 'end', 'date'] as const)
      if (k in o && !isValidDate(o[k])) err('INVALID_DATE', `"${k}" no es una fecha válida (${JSON.stringify(o[k])}). Usa el formato AAAA-MM-DD con una fecha que exista.`);
    if ('status' in o && !ITEM_STATUSES.includes(o.status)) err('INVALID_FIELD', `"status" debe ser uno de: ${ITEM_STATUSES.join(', ')}.`);
    if ('progress' in o && !(typeof o.progress === 'number' && o.progress >= 0 && o.progress <= 100)) err('INVALID_FIELD', '"progress" debe ser un número entre 0 y 100.');
    if ('color' in o && o.color !== null && !isColor(o.color)) err('INVALID_FIELD', '"color" debe ser un color #RRGGBB o null.');
    if ('phaseId' in o && o.phaseId !== null && !this.phase(o.phaseId)) err('UNKNOWN_REFERENCE', `La fase "${o.phaseId}" no existe.`);
  }

  /** ¿Existe un camino de dependencias desde `a` hasta `b`? */
  reaches(a: string, b: string): boolean {
    const seen = new Set<string>();
    const stack = [a];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === b) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const d of this.b.dependencies) if (d.from === cur) stack.push(d.to);
    }
    return false;
  }

  apply(o: any, err: Err): string | void {
    const b = this.b;
    let failed = false;
    const e: Err = (c, m) => ((failed = true), err(c, m));
    switch (o.op) {
      case 'add_phase': {
        if (typeof o.name !== 'string' || !o.name.trim()) e('INVALID_FIELD', '"name" debe ser un texto no vacío.');
        if ('color' in o && !isColor(o.color)) e('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
        if ('index' in o && !Number.isInteger(o.index)) e('INVALID_FIELD', '"index" debe ser un entero.');
        if (failed) return;
        const id = this.space.claim(o, 'phs', e);
        if (!id) return;
        const ph: Phase = { id, name: o.name.trim(), color: o.color ?? PALETTE[(b.phases.length + 1) % PALETTE.length] };
        const idx = Number.isInteger(o.index) ? Math.max(0, Math.min(b.phases.length, o.index)) : b.phases.length;
        b.phases.splice(idx, 0, ph);
        return id;
      }
      case 'update_phase': {
        const ph = this.phase(o.id);
        if (!ph) return e('UNKNOWN_REFERENCE', `La fase "${o.id}" no existe.`);
        if ('name' in o && (typeof o.name !== 'string' || !o.name.trim())) e('INVALID_FIELD', '"name" debe ser un texto no vacío.');
        if ('color' in o && !isColor(o.color)) e('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
        if ('collapsed' in o && typeof o.collapsed !== 'boolean') e('INVALID_FIELD', '"collapsed" debe ser true o false.');
        if (failed) return;
        if ('name' in o) ph.name = o.name.trim();
        if ('color' in o) ph.color = o.color;
        if ('collapsed' in o) {
          if (o.collapsed) ph.collapsed = true;
          else delete ph.collapsed;
        }
        return;
      }
      case 'move_phase': {
        const i = b.phases.findIndex((p) => p.id === o.id);
        if (i < 0) return e('UNKNOWN_REFERENCE', `La fase "${o.id}" no existe.`);
        if (!Number.isInteger(o.index)) return e('INVALID_FIELD', '"index" debe ser un entero.');
        const [ph] = b.phases.splice(i, 1);
        b.phases.splice(Math.max(0, Math.min(b.phases.length, o.index)), 0, ph);
        return;
      }
      case 'delete_phase': {
        if (!this.phase(o.id)) return e('UNKNOWN_REFERENCE', `La fase "${o.id}" no existe.`);
        b.phases = b.phases.filter((p) => p.id !== o.id);
        for (const it of b.items) if (it.phaseId === o.id) it.phaseId = null;
        this.space.ids.delete(o.id);
        return;
      }
      case 'add_task':
      case 'add_milestone': {
        const milestone = o.op === 'add_milestone';
        if (typeof o.name !== 'string' || !o.name.trim()) e('INVALID_FIELD', '"name" debe ser un texto no vacío.');
        if (milestone && !('date' in o)) e('INVALID_DATE', 'Falta "date" (AAAA-MM-DD).');
        if (!milestone && (!('start' in o) || !('end' in o))) e('INVALID_DATE', 'Faltan "start" y "end" (AAAA-MM-DD).');
        this.checkItem(o, e);
        if (failed) return;
        const start: string = milestone ? o.date : o.start;
        const end: string = milestone ? o.date : o.end;
        if (dateToDay(end) < dateToDay(start)) return e('INVALID_DATE', `La fecha de fin (${end}) es anterior a la de inicio (${start}).`);
        const id = this.space.claim(o, milestone ? 'mil' : 'tsk', e);
        if (!id) return;
        const item: RoadmapItem = {
          id, kind: milestone ? 'milestone' : 'task', phaseId: null, name: '', start, end, status: 'todo', progress: 0, owner: '', notes: '',
          ...pick(o, ITEM_KEYS),
        };
        item.name = item.name.trim();
        if ((item as any).color === null) delete item.color;
        b.items.push(item);
        return id;
      }
      case 'update_item': {
        const it = this.item(o.id);
        if (!it) return e('UNKNOWN_REFERENCE', `El elemento "${o.id}" no existe.`);
        if ('name' in o && (typeof o.name !== 'string' || !o.name.trim())) e('INVALID_FIELD', '"name" debe ser un texto no vacío.');
        this.checkItem(o, e);
        if (failed) return;
        let start = it.start, end = it.end;
        if (it.kind === 'milestone') {
          const d = o.date ?? o.start ?? o.end;
          if (d) start = end = d;
        } else {
          if ('date' in o) return e('INVALID_FIELD', '"date" solo se usa en hitos; para tareas usa "start" y "end".');
          if (o.start) start = o.start;
          if (o.end) end = o.end;
          if (dateToDay(end) < dateToDay(start)) return e('INVALID_DATE', `La fecha de fin (${end}) es anterior a la de inicio (${start}).`);
        }
        Object.assign(it, pick(o, ITEM_KEYS), { start, end });
        if ('name' in o) it.name = o.name.trim();
        if ((it as any).color === null) delete it.color;
        return;
      }
      case 'move_item': {
        const i = b.items.findIndex((x) => x.id === o.id);
        if (i < 0) return e('UNKNOWN_REFERENCE', `El elemento "${o.id}" no existe.`);
        if ('phaseId' in o && o.phaseId !== null && !this.phase(o.phaseId)) return e('UNKNOWN_REFERENCE', `La fase "${o.phaseId}" no existe.`);
        if ('index' in o && !Number.isInteger(o.index)) return e('INVALID_FIELD', '"index" debe ser un entero.');
        const [it] = b.items.splice(i, 1);
        if ('phaseId' in o) it.phaseId = o.phaseId;
        // "index" es la posición dentro de la fase de destino.
        const siblings = b.items.filter((x) => x.phaseId === it.phaseId);
        const idx = Number.isInteger(o.index) ? Math.max(0, Math.min(siblings.length, o.index)) : siblings.length;
        const anchor = siblings[idx];
        const at = anchor ? b.items.indexOf(anchor) : siblings.length ? b.items.indexOf(siblings[siblings.length - 1]) + 1 : b.items.length;
        b.items.splice(at, 0, it);
        return;
      }
      case 'delete_item': {
        if (!this.item(o.id)) return e('UNKNOWN_REFERENCE', `El elemento "${o.id}" no existe.`);
        b.items = b.items.filter((x) => x.id !== o.id);
        for (const d of b.dependencies) if (d.from === o.id || d.to === o.id) this.space.ids.delete(d.id);
        b.dependencies = b.dependencies.filter((d) => d.from !== o.id && d.to !== o.id);
        this.space.ids.delete(o.id);
        return;
      }
      case 'add_dependency': {
        if (!this.item(o.from)) e('UNKNOWN_REFERENCE', `La dependencia parte de un elemento inexistente ("${o.from}").`);
        if (!this.item(o.to)) e('UNKNOWN_REFERENCE', `La dependencia apunta a un elemento inexistente ("${o.to}").`);
        if (failed) return;
        if (o.from === o.to) return e('DEPENDENCY_CYCLE', 'Un elemento no puede depender de sí mismo.');
        if (b.dependencies.some((d) => d.from === o.from && d.to === o.to))
          return e('DUPLICATE_ID', `Ya existe una dependencia de «${this.item(o.from)!.name}» a «${this.item(o.to)!.name}» (${o.from} → ${o.to}).`);
        if (this.reaches(o.to, o.from))
          return e('DEPENDENCY_CYCLE', `La dependencia «${this.item(o.from)!.name}» → «${this.item(o.to)!.name}» crearía un ciclo (${o.from} → ${o.to}).`);
        const id = this.space.claim(o, 'dep', e);
        if (!id) return;
        const dep: Dependency = { id, from: o.from, to: o.to, type: 'finish_to_start' };
        b.dependencies.push(dep);
        return id;
      }
      case 'delete_dependency': {
        if (!b.dependencies.some((d) => d.id === o.id)) return e('UNKNOWN_REFERENCE', `La dependencia "${o.id}" no existe.`);
        b.dependencies = b.dependencies.filter((d) => d.id !== o.id);
        this.space.ids.delete(o.id);
        return;
      }
    }
  }
}

// --- Duplicar ---------------------------------------------------------------------------

/** Operaciones para duplicar elementos y las relaciones internas entre ellos. */
export function duplicateOps(board: Board, ids: string[], offset = 32): { ops: BoardOp[]; newIds: string[] } {
  const sel = new Set(ids);
  const map = new Map<string, string>();
  const ops: BoardOp[] = [];
  if (board.type === 'nodemap') {
    for (const n of board.nodes) {
      if (!sel.has(n.id)) continue;
      const id = newId('nod');
      map.set(n.id, id);
      const { id: _old, ...rest } = n;
      ops.push({ op: 'add_node', ...rest, id, x: n.x + offset, y: n.y + offset });
    }
    for (const e of board.edges) {
      if (map.has(e.from) && map.has(e.to)) {
        const { id: _old, from, to, ...rest } = e;
        ops.push({ op: 'add_edge', ...rest, from: map.get(from)!, to: map.get(to)! });
      }
    }
  } else {
    for (const it of board.items) {
      if (!sel.has(it.id)) continue;
      const id = newId(it.kind === 'milestone' ? 'mil' : 'tsk');
      map.set(it.id, id);
      const { id: _o, kind, start, end, ...rest } = it;
      const name = `${it.name} (copia)`;
      ops.push(kind === 'milestone' ? { op: 'add_milestone', ...rest, id, name, date: start } : { op: 'add_task', ...rest, id, name, start, end });
    }
    for (const d of board.dependencies) if (map.has(d.from) && map.has(d.to)) ops.push({ op: 'add_dependency', from: map.get(d.from)!, to: map.get(d.to)! });
  }
  return { ops, newIds: [...map.values()] };
}

/** Todos los ids de elementos seleccionables de un tablero. */
export function elementIds(board: Board): string[] {
  return board.type === 'nodemap'
    ? [...board.nodes.map((n) => n.id), ...board.edges.map((e) => e.id), ...board.groups.map((g) => g.id)]
    : [...board.phases.map((p) => p.id), ...board.items.map((i) => i.id), ...board.dependencies.map((d) => d.id)];
}
