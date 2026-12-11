// Distribución automática de un mapa de nodos (algoritmo por capas de dagre).
import { Graph, layout } from '@dagrejs/dagre';
import { NodeMapBoard } from './types';

export type LayoutDirection = 'LR' | 'TB' | 'RL' | 'BT';
export const LAYOUT_DIRECTIONS: LayoutDirection[] = ['LR', 'TB', 'RL', 'BT'];

/**
 * Devuelve las nuevas posiciones (esquina superior izquierda) de los nodos indicados
 * (o de todos). Los grupos se respetan como subgrafos. El resultado se ancla a la esquina
 * superior izquierda que ocupaban los nodos antes de distribuirlos.
 */
export function computeLayout(board: NodeMapBoard, direction: LayoutDirection = 'LR', onlyIds?: string[]): Map<string, { x: number; y: number }> {
  const only = onlyIds ? new Set(onlyIds) : null;
  const nodes = board.nodes.filter((n) => !only || only.has(n.id));
  const result = new Map<string, { x: number; y: number }>();
  if (!nodes.length) return result;

  const g = new Graph({ compound: true, multigraph: true });
  g.setGraph({ rankdir: direction, nodesep: 46, ranksep: 90, edgesep: 20, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(nodes.map((n) => n.id));
  const usedGroups = new Set<string>();
  for (const n of nodes) {
    g.setNode(n.id, { width: n.width, height: n.height });
    if (n.groupId) usedGroups.add(n.groupId);
  }
  for (const gid of usedGroups) g.setNode(`__group__${gid}`, { paddingTop: 30, paddingLeft: 20, paddingRight: 20, paddingBottom: 20 } as any);
  for (const n of nodes) if (n.groupId) g.setParent(n.id, `__group__${n.groupId}`);
  for (const e of board.edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) continue;
    const lw = e.label ? Math.min(220, e.label.length * 6.6 + 16) : 0;
    g.setEdge(e.from, e.to, { width: lw, height: e.label ? 20 : 0, labelpos: 'c', minlen: 1 } as any, e.id);
  }
  layout(g);

  let minX = Infinity, minY = Infinity, oldX = Infinity, oldY = Infinity;
  for (const n of nodes) {
    const p = g.node(n.id) as any;
    minX = Math.min(minX, p.x - n.width / 2);
    minY = Math.min(minY, p.y - n.height / 2);
    oldX = Math.min(oldX, n.x);
    oldY = Math.min(oldY, n.y);
  }
  for (const n of nodes) {
    const p = g.node(n.id) as any;
    result.set(n.id, { x: Math.round(p.x - n.width / 2 - minX + oldX), y: Math.round(p.y - n.height / 2 - minY + oldY) });
  }
  return result;
}
