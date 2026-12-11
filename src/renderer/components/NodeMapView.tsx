// Lienzo del mapa de nodos: mover, conectar, seleccionar, zoom y desplazamiento.
import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MapEdge, MapGroup, MapNode, NodeMapBoard, PALETTE } from '../../model/types';
import { NODE_DEFAULTS } from '../../model/ops';
import { applyOps, cancelPreview, commitPreview, previewBoard, revealHooks, setSelection, store, useStore } from '../store';
import { boundsOf, center, edgeEndpoints, intersects, normRect, Pt, Rect, snap } from '../geometry';

const GROUP_PAD = 20;
const GROUP_TOP = 30;

/** Rectángulo de cada grupo: envuelve a sus nodos con un margen y una pestaña para el título. */
export function groupRects(board: NodeMapBoard): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const g of board.groups) {
    const b = boundsOf(board.nodes.filter((n) => n.groupId === g.id));
    if (b) out.set(g.id, { x: b.x - GROUP_PAD, y: b.y - GROUP_TOP - 8, width: b.width + GROUP_PAD * 2, height: b.height + GROUP_TOP + 8 + GROUP_PAD });
  }
  return out;
}

interface Viewport { x: number; y: number; zoom: number }
const viewports = new Map<string, Viewport>();
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Comandos de vista que la barra de herramientas y el menú pueden invocar. */
export const mapViewCommands = {
  zoomBy: (_f: number) => {},
  fit: () => {},
  addNodeAtCenter: () => {},
  reveal: (_id: string) => {},
};

type Interaction =
  | { kind: 'drag'; start: Pt; origins: Map<string, Pt>; moved: boolean }
  | { kind: 'pan'; start: Pt; vp: Viewport }
  | { kind: 'marquee'; start: Pt; cur: Pt; additive: boolean; base: string[] }
  | { kind: 'connect'; from: string; cur: Pt };

export function NodeMapView({ board }: { board: NodeMapBoard }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const selection = useStore((s) => s.selection);
  const [vp, setVp] = useState<Viewport>(() => viewports.get(board.id) ?? { x: 80, y: 80, zoom: 1 });
  const vpRef = useRef(vp);
  vpRef.current = vp;
  const [inter, setInter] = useState<Interaction | null>(null);
  const interRef = useRef<Interaction | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const boardRef = useRef(board);
  boardRef.current = board;

  const updateVp = useCallback(
    (next: Viewport) => {
      viewports.set(board.id, next);
      setVp(next);
    },
    [board.id],
  );

  // Cambio de tablero: recupera su vista (o ajusta el contenido la primera vez).
  const firstFit = useRef<string | null>(null);
  useLayoutEffect(() => {
    const saved = viewports.get(board.id);
    if (saved) setVp(saved);
    else if (firstFit.current !== board.id) {
      firstFit.current = board.id;
      fitTo(board.nodes);
    }
    setEditing(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  const toWorld = useCallback((clientX: number, clientY: number): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = vpRef.current;
    return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom };
  }, []);

  function fitTo(nodes: MapNode[]) {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const b = boundsOf(nodes);
    if (!b || r.width === 0) return updateVp({ x: r.width / 2 - 90, y: r.height / 2 - 36, zoom: 1 });
    const pad = 60;
    const zoom = clampZoom(Math.min((r.width - pad * 2) / Math.max(b.width, 1), (r.height - pad * 2) / Math.max(b.height, 1), 1.25));
    updateVp({ zoom, x: r.width / 2 - (b.x + b.width / 2) * zoom, y: r.height / 2 - (b.y + b.height / 2) * zoom });
  }

  function zoomAt(factor: number, sx: number, sy: number) {
    const v = vpRef.current;
    const zoom = clampZoom(v.zoom * factor);
    const k = zoom / v.zoom;
    updateVp({ zoom, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k });
  }

  function addNodeAt(p: Pt) {
    const res = applyOps(board.id, [{ op: 'add_node', label: 'Nuevo nodo', x: snap(p.x - NODE_DEFAULTS.width / 2), y: snap(p.y - NODE_DEFAULTS.height / 2), color: PALETTE[0] }], 'Añadir nodo', { select: 'created' });
    if (res.ok) setEditing(res.created[0]);
  }

  mapViewCommands.zoomBy = (f) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (r) zoomAt(f, r.width / 2, r.height / 2);
  };
  mapViewCommands.fit = () => fitTo(boardRef.current.nodes);
  mapViewCommands.reveal = (id: string) => {
    const b = boardRef.current;
    const svg = svgRef.current;
    if (!svg) return;
    let target: Rect | undefined = b.nodes.find((n) => n.id === id);
    if (!target) {
      const e = b.edges.find((x) => x.id === id);
      if (e) target = boundsOf(b.nodes.filter((n) => n.id === e.from || n.id === e.to)) ?? undefined;
    }
    if (!target) target = groupRects(b).get(id);
    if (!target) return;
    const r = svg.getBoundingClientRect();
    const v = vpRef.current;
    const zoom = Math.max(v.zoom, 0.6);
    updateVp({ zoom, x: r.width / 2 - (target.x + target.width / 2) * zoom, y: r.height / 2 - (target.y + target.height / 2) * zoom });
  };
  revealHooks.reveal = (id) => mapViewCommands.reveal(id);
  mapViewCommands.addNodeAtCenter = () => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = vpRef.current;
    // Desplaza un poco cada nodo nuevo para que no se apilen exactamente.
    const jitter = (boardRef.current.nodes.length % 5) * 24;
    addNodeAt({ x: (r.width / 2 - v.x) / v.zoom + jitter, y: (r.height / 2 - v.y) / v.zoom + jitter });
  };

  // Rueda: desplazar; Ctrl + rueda: zoom centrado en el puntero.
  useEffect(() => {
    const svg = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      } else {
        const v = vpRef.current;
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        updateVp({ ...v, x: v.x - dx, y: v.y - dy });
      }
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateVp]);

  // Barra espaciadora mantenida: modo mano para desplazar.
  useEffect(() => {
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isField(e.target)) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const begin = (i: Interaction) => {
    interRef.current = i;
    setInter(i);
  };

  // Movimiento y fin de cada interacción (escuchado en la ventana para no perder el puntero).
  useEffect(() => {
    if (!inter) return;
    const move = (e: PointerEvent) => {
      const cur = interRef.current;
      if (!cur) return;
      if (cur.kind === 'pan') {
        updateVp({ ...cur.vp, x: cur.vp.x + e.clientX - cur.start.x, y: cur.vp.y + e.clientY - cur.start.y });
        return;
      }
      const p = toWorld(e.clientX, e.clientY);
      if (cur.kind === 'drag') {
        const dx = p.x - cur.start.x;
        const dy = p.y - cur.start.y;
        if (!cur.moved && Math.hypot(dx, dy) * vpRef.current.zoom < 3) return;
        cur.moved = true;
        const b = boardRef.current;
        previewBoard({
          ...b,
          nodes: b.nodes.map((n) => {
            const o = cur.origins.get(n.id);
            return o ? { ...n, x: snap(o.x + dx), y: snap(o.y + dy) } : n;
          }),
        });
      } else if (cur.kind === 'marquee') {
        const next = { ...cur, cur: p };
        interRef.current = next;
        setInter(next);
        const r = normRect(cur.start, p);
        const hit = boardRef.current.nodes.filter((n) => intersects(r, n)).map((n) => n.id);
        setSelection(cur.additive ? Array.from(new Set([...cur.base, ...hit])) : hit);
      } else if (cur.kind === 'connect') {
        const next = { ...cur, cur: p };
        interRef.current = next;
        setInter(next);
      }
    };
    const up = (e: PointerEvent) => {
      const cur = interRef.current;
      interRef.current = null;
      setInter(null);
      if (!cur) return;
      if (cur.kind === 'drag') {
        if (cur.moved) commitPreview(cur.origins.size > 1 ? 'Mover nodos' : 'Mover nodo');
      } else if (cur.kind === 'connect') {
        const p = toWorld(e.clientX, e.clientY);
        const target = nodeAt(boardRef.current, p);
        const b = boardRef.current;
        if (target && target.id !== cur.from) {
          applyOps(b.id, [{ op: 'add_edge', from: cur.from, to: target.id }], 'Conectar nodos');
        } else if (!target) {
          // Soltar en vacío: crea un nodo nuevo ya conectado.
          const id = `nod_${Math.random().toString(36).slice(2, 14)}`;
          const src = b.nodes.find((n) => n.id === cur.from);
          const res = applyOps(
            b.id,
            [
              { op: 'add_node', id, label: 'Nuevo nodo', x: snap(p.x - NODE_DEFAULTS.width / 2), y: snap(p.y - NODE_DEFAULTS.height / 2), color: src?.color ?? PALETTE[0] },
              { op: 'add_edge', from: cur.from, to: id },
            ],
            'Añadir nodo conectado',
            { select: 'created' },
          );
          if (res.ok) setEditing(id);
        }
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && interRef.current) {
        if (interRef.current.kind === 'drag') cancelPreview();
        interRef.current = null;
        setInter(null);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
    // Solo depende de si hay una interacción en curso y de su tipo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inter?.kind]);

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button === 1 || e.button === 2 || spaceDown) {
      e.preventDefault();
      return begin({ kind: 'pan', start: { x: e.clientX, y: e.clientY }, vp: vpRef.current });
    }
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = toWorld(e.clientX, e.clientY);
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    if (!additive) setSelection([]);
    begin({ kind: 'marquee', start: p, cur: p, additive, base: additive ? store.get().selection : [] });
  };

  const onNodeDown = (e: React.PointerEvent, node: MapNode) => {
    e.stopPropagation();
    if (e.button === 1 || spaceDown) return onBackgroundDown(e);
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const sel = store.get().selection;
    let nextSel = sel;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      nextSel = sel.includes(node.id) ? sel.filter((x) => x !== node.id) : [...sel, node.id];
      setSelection(nextSel);
      if (!nextSel.includes(node.id)) return;
    } else if (!sel.includes(node.id)) {
      nextSel = [node.id];
      setSelection(nextSel);
    }
    const ids = new Set(nextSel);
    const origins = new Map<string, Pt>();
    for (const n of board.nodes) if (ids.has(n.id) || (n.groupId && ids.has(n.groupId))) origins.set(n.id, { x: n.x, y: n.y });
    begin({ kind: 'drag', start: toWorld(e.clientX, e.clientY), origins, moved: false });
  };

  const onGroupDown = (e: React.PointerEvent, group: MapGroup) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const sel = store.get().selection;
    let nextSel = sel;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      nextSel = sel.includes(group.id) ? sel.filter((x) => x !== group.id) : [...sel, group.id];
    } else if (!sel.includes(group.id)) nextSel = [group.id];
    setSelection(nextSel);
    const ids = new Set(nextSel);
    const origins = new Map<string, Pt>();
    for (const n of board.nodes) if (ids.has(n.id) || (n.groupId && ids.has(n.groupId))) origins.set(n.id, { x: n.x, y: n.y });
    begin({ kind: 'drag', start: toWorld(e.clientX, e.clientY), origins, moved: false });
  };

  const onHandleDown = (e: React.PointerEvent, node: MapNode) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    begin({ kind: 'connect', from: node.id, cur: toWorld(e.clientX, e.clientY) });
  };

  const onEdgeDown = (e: React.PointerEvent, edge: MapEdge) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const sel = store.get().selection;
    if (e.ctrlKey || e.metaKey || e.shiftKey) setSelection(sel.includes(edge.id) ? sel.filter((x) => x !== edge.id) : [...sel, edge.id]);
    else setSelection([edge.id]);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const p = toWorld(e.clientX, e.clientY);
    const n = nodeAt(board, p);
    if (n) setEditing(n.id);
    else addNodeAt(p);
  };

  const selSet = new Set(selection);
  const hits = useStore((s) => s.search.hits);
  const hitSet = new Set(hits);
  const currentHit = useStore((s) => s.search.hits[s.search.current]);
  const gRects = groupRects(board);
  const nodeById = new Map(board.nodes.map((n) => [n.id, n]));
  const connectTarget = inter?.kind === 'connect' ? nodeAt(board, inter.cur) : undefined;
  const gridSize = 24 * vp.zoom;

  return (
    <div className={`map-view ${spaceDown || inter?.kind === 'pan' ? 'panning' : ''}`} data-testid="map-view">
      <svg
        ref={svgRef}
        className="map-svg"
        onPointerDown={onBackgroundDown}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="grid-minor" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse" x={vp.x} y={vp.y}>
            <path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="#2a281f" strokeWidth="1" />
          </pattern>
          <pattern id="grid-major" width={gridSize * 5} height={gridSize * 5} patternUnits="userSpaceOnUse" x={vp.x} y={vp.y}>
            <rect width={gridSize * 5} height={gridSize * 5} fill="url(#grid-minor)" />
            <path d={`M ${gridSize * 5} 0 L 0 0 0 ${gridSize * 5}`} fill="none" stroke="#353224" strokeWidth="1" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 z" fill="#cfc6a4" />
          </marker>
          <marker id="arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 z" fill="#f2cf4a" />
          </marker>
        </defs>
        <rect className="grid-bg" width="100%" height="100%" fill="url(#grid-major)" />
        <g transform={`translate(${vp.x} ${vp.y}) scale(${vp.zoom})`}>
          <g className="groups">
            {board.groups.map((g) => {
              const r = gRects.get(g.id);
              if (!r) return null;
              return <GroupView key={g.id} group={g} rect={r} selected={selSet.has(g.id)} hit={hitSet.has(g.id)} onDown={onGroupDown} />;
            })}
          </g>
          <g className="edges">
            {board.edges.map((e) => {
              const a = nodeById.get(e.from);
              const b = nodeById.get(e.to);
              if (!a || !b) return null;
              return <EdgeView key={e.id} edge={e} a={a} b={b} selected={selSet.has(e.id)} hit={hitSet.has(e.id) ? (currentHit === e.id ? 2 : 1) : 0} onDown={onEdgeDown} />;
            })}
          </g>
          {inter?.kind === 'connect' && nodeById.get(inter.from) && (
            <line
              className="edge-temp"
              x1={center(nodeById.get(inter.from)!).x}
              y1={center(nodeById.get(inter.from)!).y}
              x2={connectTarget ? center(connectTarget).x : inter.cur.x}
              y2={connectTarget ? center(connectTarget).y : inter.cur.y}
              markerEnd="url(#arrow-sel)"
            />
          )}
          <g className="nodes">
            {board.nodes.map((n) => (
              <NodeView
                key={n.id}
                node={n}
                selected={selSet.has(n.id)}
                hit={hitSet.has(n.id) ? (currentHit === n.id ? 2 : 1) : 0}
                target={connectTarget?.id === n.id && inter?.kind === 'connect' && inter.from !== n.id}
                onDown={onNodeDown}
                onHandleDown={onHandleDown}
              />
            ))}
          </g>
          {editing && nodeById.get(editing) && (
            <InlineEditor key={editing} node={nodeById.get(editing)!} boardId={board.id} onDone={() => setEditing(null)} />
          )}
        </g>
        {inter?.kind === 'marquee' && (() => {
          const r = normRect(inter.start, inter.cur);
          return <rect className="marquee" x={r.x * vp.zoom + vp.x} y={r.y * vp.zoom + vp.y} width={r.width * vp.zoom} height={r.height * vp.zoom} />;
        })()}
      </svg>
      {board.nodes.length === 0 && (
        <div className="empty-hint">
          <div className="empty-title">Mapa vacío</div>
          <div>Haz doble clic en el lienzo o pulsa <kbd>N</kbd> para añadir un nodo.</div>
          <div>Arrastra desde el punto de un nodo hasta otro para conectarlos.</div>
        </div>
      )}
      <div className="zoom-badge">{Math.round(vp.zoom * 100)}%</div>
    </div>
  );
}

function nodeAt(board: NodeMapBoard, p: Pt): MapNode | undefined {
  for (let i = board.nodes.length - 1; i >= 0; i--) {
    const n = board.nodes[i];
    if (p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + n.height) return n;
  }
  return undefined;
}

const NodeView = memo(function NodeView({
  node, selected, hit, target, onDown, onHandleDown,
}: {
  node: MapNode;
  selected: boolean;
  hit: number;
  target: boolean;
  onDown: (e: React.PointerEvent, n: MapNode) => void;
  onHandleDown: (e: React.PointerEvent, n: MapNode) => void;
}) {
  const { x, y, width: w, height: h, color } = node;
  const common = { className: 'node-shape', stroke: color, fill: '#1a1913' };
  let shape: React.ReactNode;
  if (node.shape === 'ellipse') shape = <ellipse {...common} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />;
  else if (node.shape === 'diamond')
    shape = <polygon {...common} points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} />;
  else shape = <rect {...common} x={x} y={y} width={w} height={h} rx={node.shape === 'rounded' ? 10 : 2} />;
  return (
    <g
      className={`node ${selected ? 'selected' : ''} ${target ? 'target' : ''} ${hit ? 'hit' : ''} ${hit === 2 ? 'hit-current' : ''}`}
      data-node-id={node.id}
      onPointerDown={(e) => onDown(e, node)}
      style={{ ['--node-color' as string]: color }}
    >
      {shape}
      <foreignObject x={x} y={y} width={w} height={h} pointerEvents="none">
        <div className={`node-content shape-${node.shape}`}>
          <div className="node-label">{node.label || ' '}</div>
          {node.text && <div className="node-text">{node.text}</div>}
        </div>
      </foreignObject>
      <circle className="handle" data-handle-for={node.id} cx={x + w} cy={y + h / 2} r={6} onPointerDown={(e) => onHandleDown(e, node)} />
    </g>
  );
});

function GroupView({ group, rect, selected, hit, onDown }: { group: MapGroup; rect: Rect; selected: boolean; hit: boolean; onDown: (e: React.PointerEvent, g: MapGroup) => void }) {
  const tabW = Math.min(rect.width, Math.max(60, group.label.length * 7.4 + 22));
  return (
    <g className={`group ${selected ? 'selected' : ''} ${hit ? 'hit' : ''}`} data-group-id={group.id} style={{ ['--group-color' as string]: group.color }}>
      <rect className="group-frame" x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={12} />
      <g className="group-tab" onPointerDown={(e) => onDown(e, group)}>
        <rect x={rect.x} y={rect.y} width={tabW} height={24} rx={8} />
        <text x={rect.x + 11} y={rect.y + 16}>{group.label.length > 40 ? group.label.slice(0, 39) + '…' : group.label}</text>
      </g>
    </g>
  );
}

const EdgeView = memo(function EdgeView({
  edge, a, b, selected, hit, onDown,
}: {
  edge: MapEdge;
  a: MapNode;
  b: MapNode;
  selected: boolean;
  hit: number;
  onDown: (e: React.PointerEvent, ed: MapEdge) => void;
}) {
  let p: Pt, q: Pt;
  if (a.id === b.id) {
    p = { x: a.x + a.width, y: a.y + a.height / 2 };
    q = { x: a.x + a.width / 2, y: a.y };
  } else [p, q] = edgeEndpoints(a, b);
  const marker = selected ? 'url(#arrow-sel)' : 'url(#arrow)';
  const d = a.id === b.id ? `M ${p.x} ${p.y} C ${p.x + 60} ${p.y} ${q.x} ${q.y - 60} ${q.x} ${q.y}` : `M ${p.x} ${p.y} L ${q.x} ${q.y}`;
  const mid = a.id === b.id ? { x: p.x + 30, y: q.y - 30 } : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const lw = edge.label ? Math.min(220, edge.label.length * 6.6 + 16) : 0;
  return (
    <g className={`edge ${selected ? 'selected' : ''} ${hit ? 'hit' : ''}`} data-edge-id={edge.id} onPointerDown={(e) => onDown(e, edge)}>
      <path className="edge-hit" d={d} />
      <path
        className="edge-line"
        d={d}
        strokeDasharray={edge.style === 'dashed' ? '7 5' : undefined}
        markerEnd={edge.arrow !== 'none' ? marker : undefined}
        markerStart={edge.arrow === 'both' ? marker : undefined}
      />
      {edge.label && (
        <g className="edge-label">
          <rect x={mid.x - lw / 2} y={mid.y - 10} width={lw} height={20} rx={10} />
          <text x={mid.x} y={mid.y + 4} textAnchor="middle">
            {edge.label.length > 32 ? edge.label.slice(0, 31) + '…' : edge.label}
          </text>
        </g>
      )}
    </g>
  );
});

function InlineEditor({ node, boardId, onDone }: { node: MapNode; boardId: string; onDone: () => void }) {
  const [value, setValue] = useState(node.label);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = () => {
    if (done.current) return;
    done.current = true;
    if (value !== node.label) applyOps(boardId, [{ op: 'update_node', id: node.id, label: value }], 'Editar texto del nodo');
    onDone();
  };
  return (
    <foreignObject x={node.x} y={node.y} width={node.width} height={node.height}>
      <textarea
        ref={ref}
        className="inline-editor"
        data-testid="inline-editor"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            done.current = true;
            onDone();
          }
        }}
      />
    </foreignObject>
  );
}
