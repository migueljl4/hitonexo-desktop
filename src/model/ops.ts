// Motor de operaciones sobre un mapa de nodos. Todas las ediciones (manuales y, en fases
// posteriores, las de la API para asistentes de IA) pasan por aquí: se validan en bloque
// y, si alguna falla, no se aplica ninguna.
import { EdgeArrow, EdgeStyle, MapEdge, MapNode, NODE_SHAPES, NodeMapBoard, NodeShape, PALETTE } from './types';
import { clone, isColor, isValidId, newId } from './util';

export type NodeFields = Partial<Omit<MapNode, 'id'>>;
export type EdgeFields = Partial<Omit<MapEdge, 'id' | 'from' | 'to'>> & { from?: string; to?: string };

export type MapOp =
  | ({ op: 'add_node'; id?: string } & NodeFields)
  | ({ op: 'update_node'; id: string } & NodeFields)
  | { op: 'delete_node'; id: string }
  | ({ op: 'add_edge'; id?: string; from: string; to: string } & EdgeFields)
  | ({ op: 'update_edge'; id: string } & EdgeFields)
  | { op: 'delete_edge'; id: string }
  | { op: 'rename_board'; name: string };

export interface OpError {
  index: number;
  op: string;
  code: 'UNKNOWN_OP' | 'INVALID_FIELD' | 'DUPLICATE_ID' | 'UNKNOWN_REFERENCE';
  message: string;
}

export type ApplyResult =
  | { ok: true; board: NodeMapBoard; created: string[] }
  | { ok: false; errors: OpError[] };

export const NODE_DEFAULTS = { width: 180, height: 72 };

const NODE_KEYS = ['label', 'text', 'x', 'y', 'width', 'height', 'color', 'shape', 'groupId'] as const;
const EDGE_KEYS = ['from', 'to', 'label', 'style', 'arrow'] as const;

function checkNodeFields(o: any, err: (code: OpError['code'], m: string) => void, groupIds: Set<string>) {
  for (const k of ['label', 'text'] as const) if (k in o && typeof o[k] !== 'string') err('INVALID_FIELD', `"${k}" debe ser texto.`);
  for (const k of ['x', 'y'] as const) if (k in o && !(typeof o[k] === 'number' && Number.isFinite(o[k]))) err('INVALID_FIELD', `"${k}" debe ser un número.`);
  if ('width' in o && !(typeof o.width === 'number' && o.width >= 40 && o.width <= 2000)) err('INVALID_FIELD', '"width" debe estar entre 40 y 2000.');
  if ('height' in o && !(typeof o.height === 'number' && o.height >= 30 && o.height <= 2000)) err('INVALID_FIELD', '"height" debe estar entre 30 y 2000.');
  if ('color' in o && !isColor(o.color)) err('INVALID_FIELD', '"color" debe ser un color #RRGGBB.');
  if ('shape' in o && !NODE_SHAPES.includes(o.shape)) err('INVALID_FIELD', `"shape" debe ser uno de: ${NODE_SHAPES.join(', ')}.`);
  if ('groupId' in o && o.groupId !== null && !groupIds.has(o.groupId)) err('UNKNOWN_REFERENCE', `El grupo "${o.groupId}" no existe.`);
}

function checkEdgeFields(o: any, err: (code: OpError['code'], m: string) => void) {
  if ('label' in o && typeof o.label !== 'string') err('INVALID_FIELD', '"label" debe ser texto.');
  if ('style' in o && !['solid', 'dashed'].includes(o.style)) err('INVALID_FIELD', '"style" debe ser "solid" o "dashed".');
  if ('arrow' in o && !['end', 'both', 'none'].includes(o.arrow)) err('INVALID_FIELD', '"arrow" debe ser "end", "both" o "none".');
}

function pick<T extends object>(o: any, keys: readonly string[]): Partial<T> {
  const r: any = {};
  for (const k of keys) if (k in o) r[k] = o[k];
  return r;
}

/** Aplica un lote de operaciones sobre una copia del tablero. No modifica el original. */
export function applyMapOps(board: NodeMapBoard, ops: MapOp[]): ApplyResult {
  const b = clone(board);
  const errors: OpError[] = [];
  const created: string[] = [];
  const nodeIdx = new Map(b.nodes.map((n, i) => [n.id, i]));
  const edgeIdx = new Map(b.edges.map((e, i) => [e.id, i]));
  const groupIds = new Set(b.groups.map((g) => g.id));
  const allIds = () => new Set<string>([b.id, ...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id), ...groupIds]);
  const ids = allIds();
  let dirtyIndex = false;
  const reindex = () => {
    if (!dirtyIndex) return;
    nodeIdx.clear();
    b.nodes.forEach((n, i) => nodeIdx.set(n.id, i));
    edgeIdx.clear();
    b.edges.forEach((e, i) => edgeIdx.set(e.id, i));
    dirtyIndex = false;
  };

  if (!Array.isArray(ops)) return { ok: false, errors: [{ index: -1, op: '', code: 'INVALID_FIELD', message: 'Las operaciones deben ser una lista.' }] };

  ops.forEach((o: any, index) => {
    reindex();
    const opName = typeof o?.op === 'string' ? o.op : '';
    let failed = false;
    const err = (code: OpError['code'], message: string) => {
      failed = true;
      errors.push({ index, op: opName, code, message });
    };
    const claimId = (prefix: 'nod' | 'edg'): string | null => {
      if (o.id === undefined) {
        let id = newId(prefix);
        while (ids.has(id)) id = newId(prefix);
        return id;
      }
      if (!isValidId(o.id)) return err('INVALID_FIELD', `Identificador no válido: ${JSON.stringify(o.id)}.`), null;
      if (ids.has(o.id)) return err('DUPLICATE_ID', `El identificador "${o.id}" ya existe.`), null;
      return o.id;
    };

    switch (opName) {
      case 'add_node': {
        checkNodeFields(o, err, groupIds);
        const id = claimId('nod');
        if (failed || !id) return;
        const node: MapNode = {
          id,
          label: 'Nuevo nodo',
          text: '',
          x: 0,
          y: 0,
          width: NODE_DEFAULTS.width,
          height: NODE_DEFAULTS.height,
          color: PALETTE[0],
          shape: 'rounded' as NodeShape,
          groupId: null,
          ...pick<MapNode>(o, NODE_KEYS),
        };
        ids.add(id);
        b.nodes.push(node);
        nodeIdx.set(id, b.nodes.length - 1);
        created.push(id);
        return;
      }
      case 'update_node': {
        const i = nodeIdx.get(o.id);
        if (i === undefined) return err('UNKNOWN_REFERENCE', `El nodo "${o.id}" no existe.`);
        checkNodeFields(o, err, groupIds);
        if (failed) return;
        Object.assign(b.nodes[i], pick<MapNode>(o, NODE_KEYS));
        return;
      }
      case 'delete_node': {
        if (!nodeIdx.has(o.id)) return err('UNKNOWN_REFERENCE', `El nodo "${o.id}" no existe.`);
        b.nodes = b.nodes.filter((n) => n.id !== o.id);
        const removed = b.edges.filter((e) => e.from === o.id || e.to === o.id).map((e) => e.id);
        b.edges = b.edges.filter((e) => e.from !== o.id && e.to !== o.id);
        ids.delete(o.id);
        removed.forEach((r) => ids.delete(r));
        dirtyIndex = true;
        return;
      }
      case 'add_edge': {
        if (!nodeIdx.has(o.from)) err('UNKNOWN_REFERENCE', `La conexión parte de un nodo inexistente ("${o.from}").`);
        if (!nodeIdx.has(o.to)) err('UNKNOWN_REFERENCE', `La conexión apunta a un nodo inexistente ("${o.to}").`);
        checkEdgeFields(o, err);
        const id = claimId('edg');
        if (failed || !id) return;
        const edge: MapEdge = {
          id, from: o.from, to: o.to, label: '', style: 'solid' as EdgeStyle, arrow: 'end' as EdgeArrow,
          ...pick<MapEdge>(o, ['label', 'style', 'arrow']),
        };
        ids.add(id);
        b.edges.push(edge);
        edgeIdx.set(id, b.edges.length - 1);
        created.push(id);
        return;
      }
      case 'update_edge': {
        const i = edgeIdx.get(o.id);
        if (i === undefined) return err('UNKNOWN_REFERENCE', `La conexión "${o.id}" no existe.`);
        if ('from' in o && !nodeIdx.has(o.from)) err('UNKNOWN_REFERENCE', `La conexión parte de un nodo inexistente ("${o.from}").`);
        if ('to' in o && !nodeIdx.has(o.to)) err('UNKNOWN_REFERENCE', `La conexión apunta a un nodo inexistente ("${o.to}").`);
        checkEdgeFields(o, err);
        if (failed) return;
        Object.assign(b.edges[i], pick<MapEdge>(o, EDGE_KEYS));
        return;
      }
      case 'delete_edge': {
        if (!edgeIdx.has(o.id)) return err('UNKNOWN_REFERENCE', `La conexión "${o.id}" no existe.`);
        b.edges = b.edges.filter((e) => e.id !== o.id);
        ids.delete(o.id);
        dirtyIndex = true;
        return;
      }
      case 'rename_board': {
        if (typeof o.name !== 'string' || !o.name.trim()) return err('INVALID_FIELD', '"name" debe ser un texto no vacío.');
        b.name = o.name.trim();
        return;
      }
      default:
        err('UNKNOWN_OP', `Operación desconocida: ${JSON.stringify(o?.op)}.`);
    }
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, board: b, created };
}

/** Operaciones para duplicar nodos (y las conexiones entre ellos) con un desplazamiento. */
export function duplicateOps(board: NodeMapBoard, nodeIds: string[], offset = 32): { ops: MapOp[]; newIds: string[] } {
  const sel = new Set(nodeIds);
  const map = new Map<string, string>();
  const ops: MapOp[] = [];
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
  return { ops, newIds: [...map.values()] };
}
