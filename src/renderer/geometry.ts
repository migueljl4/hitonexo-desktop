import { MapNode } from '../model/types';

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }

export const center = (n: Rect): Pt => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 });

/** Punto del borde del nodo en la dirección de `toward` (desde su centro). */
export function boundaryPoint(n: MapNode, toward: Pt): Pt {
  const c = center(n);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = n.width / 2;
  const hh = n.height / 2;
  let t: number;
  if (n.shape === 'ellipse') {
    t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  } else if (n.shape === 'diamond') {
    t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  } else {
    t = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, dy !== 0 ? hh / Math.abs(dy) : Infinity);
  }
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export function edgeEndpoints(a: MapNode, b: MapNode): [Pt, Pt] {
  return [boundaryPoint(a, center(b)), boundaryPoint(b, center(a))];
}

export function boundsOf(nodes: Rect[]): Rect | null {
  if (!nodes.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const n of nodes) {
    x1 = Math.min(x1, n.x);
    y1 = Math.min(y1, n.y);
    x2 = Math.max(x2, n.x + n.width);
    y2 = Math.max(y2, n.y + n.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function normRect(p: Pt, q: Pt): Rect {
  return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) };
}

export const snap = (v: number, step = 8) => Math.round(v / step) * step;
