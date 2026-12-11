// Vista interactiva de la hoja de ruta: arrastrar fechas, redimensionar, crear dependencias,
// seleccionar, zoom temporal y desplazamiento.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RoadmapBoard, RoadmapItem } from '../../model/types';
import { addDays, dateToDay, dayToDate, todayISO } from '../../model/util';
import { applyOps, cancelPreview, commitPreview, previewBoard, revealHooks, setSelection, store, toast, useStore } from '../store';
import { computeRoadmapLayout, HEADER_H, LABEL_W, NO_PHASE_ID, Row } from './layout';
import { RoadmapBody, RoadmapHeader, RoadmapLabels } from './RoadmapSvg';

const zooms = new Map<string, number>();
const MIN_PPD = 1.5;
const MAX_PPD = 60;
const clampPpd = (v: number) => Math.min(MAX_PPD, Math.max(MIN_PPD, v));

export const roadmapViewCommands = {
  zoomBy: (_f: number) => {},
  fit: () => {},
  today: () => {},
  /** Primer día visible y fase de referencia para crear elementos nuevos. */
  insertionPoint: (): { date: string; phaseId: string | null } => ({ date: todayISO(), phaseId: null }),
};

type Inter =
  | { kind: 'move'; startX: number; origin: Map<string, { start: string; end: string }>; delta: number }
  | { kind: 'resize'; id: string; edge: 'start' | 'end'; startX: number; orig: { start: string; end: string }; delta: number }
  | { kind: 'connect'; from: string; x: number; y: number }
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number; additive: boolean; base: string[] }
  | { kind: 'pan'; cx: number; cy: number; sl: number; st: number };

export function RoadmapView({ board }: { board: RoadmapBoard }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<SVGSVGElement>(null);
  const [ppd, setPpdState] = useState(() => zooms.get(board.id) ?? 14);
  const [viewW, setViewW] = useState(1000);
  const selection = useStore((s) => s.selection);
  const hits = useStore((s) => s.search.hits);
  const currentHit = useStore((s) => s.search.hits[s.search.current]);
  const [inter, setInter] = useState<Inter | null>(null);
  const interRef = useRef<Inter | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const anchor = useRef<{ day: number; offset: number } | null>(null);

  const L = useMemo(() => computeRoadmapLayout(board, ppd, viewW), [board, ppd, viewW]);
  const LRef = useRef(L);
  LRef.current = L;

  useEffect(() => {
    const el = scrollRef.current!;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth - LABEL_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const setPpd = (v: number, anchorClientX?: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    const offset = (anchorClientX ?? r.left + LABEL_W + (r.width - LABEL_W) / 2) - r.left - LABEL_W;
    anchor.current = { day: (el.scrollLeft + offset) / LRef.current.ppd + LRef.current.startDay, offset };
    const next = clampPpd(v);
    zooms.set(board.id, next);
    setPpdState(next);
  };

  // Tras cambiar el zoom, mantiene bajo el puntero el mismo día.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    scrollRef.current!.scrollLeft = (a.day - L.startDay) * L.ppd - a.offset;
  }, [L]);

  const scrollToDay = (day: number) => {
    const el = scrollRef.current!;
    el.scrollLeft = Math.max(0, (day - LRef.current.startDay) * LRef.current.ppd - (el.clientWidth - LABEL_W) / 3);
  };

  // Primera vez que se muestra un tablero: encuadra desde el primer elemento.
  const shown = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shown.current === board.id) return;
    shown.current = board.id;
    const el = scrollRef.current!;
    el.scrollTop = 0;
    const first = board.items.length ? Math.min(...board.items.map((i) => dateToDay(i.start))) : dateToDay(todayISO());
    el.scrollLeft = Math.max(0, (first - L.startDay - 3) * L.ppd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  roadmapViewCommands.zoomBy = (f) => setPpd(LRef.current.ppd * f);
  roadmapViewCommands.fit = () => {
    const b = boardRef.current;
    if (!b.items.length) return;
    const s = Math.min(...b.items.map((i) => dateToDay(i.start)));
    const e = Math.max(...b.items.map((i) => dateToDay(i.end)));
    const w = scrollRef.current!.clientWidth - LABEL_W - 60;
    const next = clampPpd(w / (e - s + 8));
    zooms.set(b.id, next);
    anchor.current = { day: s - 3, offset: 0 };
    setPpdState(next);
  };
  roadmapViewCommands.today = () => scrollToDay(dateToDay(todayISO()));
  roadmapViewCommands.insertionPoint = () => {
    const el = scrollRef.current;
    const b = boardRef.current;
    const s = store.get();
    let phaseId: string | null = null;
    const sel = s.selection.map((id) => b.items.find((i) => i.id === id)?.phaseId ?? (b.phases.some((p) => p.id === id) ? id : undefined)).find((x) => x !== undefined);
    if (sel !== undefined) phaseId = sel;
    else if (b.phases.length) phaseId = b.phases[b.phases.length - 1].id;
    const visibleDay = el ? Math.floor(el.scrollLeft / LRef.current.ppd) + LRef.current.startDay + 2 : dateToDay(todayISO());
    const today = dateToDay(todayISO());
    const viewEnd = el ? visibleDay + (el.clientWidth - LABEL_W) / LRef.current.ppd - 10 : today;
    return { date: dayToDate(today >= visibleDay && today <= viewEnd ? today : visibleDay), phaseId };
  };
  revealHooks.reveal = (id: string) => {
    const el = scrollRef.current;
    const row = LRef.current.rowById.get(id);
    const b = boardRef.current;
    if (!el) return;
    if (!row) {
      // Elemento dentro de una fase plegada: se despliega primero.
      const it = b.items.find((i) => i.id === id);
      const ph = it && b.phases.find((p) => p.id === it.phaseId);
      if (ph?.collapsed) applyOps(b.id, [{ op: 'update_phase', id: ph.id, collapsed: false }], 'Desplegar fase');
      requestAnimationFrame(() => revealHooks.reveal(id));
      return;
    }
    el.scrollTop = Math.max(0, row.y - (el.clientHeight - HEADER_H) / 2);
    if (row.item) scrollToDay(dateToDay(row.item.start));
  };

  // Ctrl + rueda: zoom temporal centrado en el puntero.
  useEffect(() => {
    const el = scrollRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setPpd(LRef.current.ppd * Math.exp(-e.deltaY * 0.0015), e.clientX);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = (i: Inter) => {
    interRef.current = i;
    setInter(i);
  };
  const bodyPoint = (e: { clientX: number; clientY: number }) => {
    const r = bodyRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const rowAtY = (y: number): Row | undefined => LRef.current.rows.find((r) => y >= r.y && y < r.y + r.h);

  useEffect(() => {
    if (!inter) return;
    const move = (e: PointerEvent) => {
      const cur = interRef.current;
      if (!cur) return;
      const b = boardRef.current;
      const L = LRef.current;
      if (cur.kind === 'pan') {
        const el = scrollRef.current!;
        el.scrollLeft = cur.sl - (e.clientX - cur.cx);
        el.scrollTop = cur.st - (e.clientY - cur.cy);
        return;
      }
      const p = bodyPoint(e);
      if (cur.kind === 'move') {
        const delta = Math.round((p.x - cur.startX) / L.ppd);
        if (delta === cur.delta) return;
        cur.delta = delta;
        previewBoard({
          ...b,
          items: b.items.map((it) => {
            const o = cur.origin.get(it.id);
            return o ? { ...it, start: addDays(o.start, delta), end: addDays(o.end, delta) } : it;
          }),
        });
      } else if (cur.kind === 'resize') {
        const delta = Math.round((p.x - cur.startX) / L.ppd);
        if (delta === cur.delta) return;
        cur.delta = delta;
        let { start, end } = cur.orig;
        if (cur.edge === 'start') start = dayToDate(Math.min(dateToDay(end), dateToDay(start) + delta));
        else end = dayToDate(Math.max(dateToDay(start), dateToDay(end) + delta));
        previewBoard({ ...b, items: b.items.map((it) => (it.id === cur.id ? { ...it, start, end } : it)) });
      } else if (cur.kind === 'connect') {
        const next = { ...cur, x: p.x, y: p.y };
        interRef.current = next;
        setInter(next);
      } else if (cur.kind === 'marquee') {
        const next = { ...cur, x1: p.x, y1: p.y };
        interRef.current = next;
        setInter(next);
        const x0 = Math.min(cur.x0, p.x), x1 = Math.max(cur.x0, p.x), y0 = Math.min(cur.y0, p.y), y1 = Math.max(cur.y0, p.y);
        const hit = L.rows
          .filter((r) => r.item && r.y < y1 && r.y + r.h > y0)
          .filter((r) => {
            const { x1: a, x2: c } = L.itemX(r.item!);
            return a < x1 && c > x0;
          })
          .map((r) => r.id);
        setSelection(cur.additive ? Array.from(new Set([...cur.base, ...hit])) : hit);
      }
    };
    const up = (e: PointerEvent) => {
      const cur = interRef.current;
      interRef.current = null;
      setInter(null);
      if (!cur) return;
      if (cur.kind === 'move') {
        if (cur.delta !== 0) commitPreview(cur.origin.size > 1 ? 'Mover fechas' : 'Mover fechas de la tarea');
        else cancelPreview();
      } else if (cur.kind === 'resize') {
        if (cur.delta !== 0) commitPreview(cur.edge === 'start' ? 'Cambiar fecha de inicio' : 'Cambiar fecha de fin');
        else cancelPreview();
      } else if (cur.kind === 'connect') {
        const row = rowAtY(bodyPoint(e).y);
        if (row?.item && row.item.id !== cur.from) {
          const res = applyOps(boardRef.current.id, [{ op: 'add_dependency', from: cur.from, to: row.item.id }], 'Añadir dependencia');
          if (!res.ok) toast(res.errors[0].message, 'error');
        }
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && interRef.current) {
        if (interRef.current.kind === 'move' || interRef.current.kind === 'resize') cancelPreview();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inter?.kind]);

  const startPan = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = scrollRef.current!;
    begin({ kind: 'pan', cx: e.clientX, cy: e.clientY, sl: el.scrollLeft, st: el.scrollTop });
  };

  const toggleSel = (id: string, e: React.PointerEvent) => {
    const sel = store.get().selection;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
      setSelection(next);
      return next;
    }
    if (!sel.includes(id)) {
      setSelection([id]);
      return [id];
    }
    return sel;
  };

  const onItemDown = (e: React.PointerEvent, it: RoadmapItem, part: 'move' | 'start' | 'end' | 'connect') => {
    e.stopPropagation();
    if (e.button === 1) return startPan(e);
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = bodyPoint(e);
    if (part === 'connect') return begin({ kind: 'connect', from: it.id, x: p.x, y: p.y });
    if (part === 'start' || part === 'end') {
      setSelection([it.id]);
      return begin({ kind: 'resize', id: it.id, edge: part, startX: p.x, orig: { start: it.start, end: it.end }, delta: 0 });
    }
    const sel = toggleSel(it.id, e);
    if (!sel.includes(it.id)) return;
    const origin = new Map<string, { start: string; end: string }>();
    for (const x of board.items) if (sel.includes(x.id)) origin.set(x.id, { start: x.start, end: x.end });
    begin({ kind: 'move', startX: p.x, origin, delta: 0 });
  };

  const onRowDown = (e: React.PointerEvent, row: Row) => {
    if (e.button === 1) return startPan(e);
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (row.id === NO_PHASE_ID) return setSelection([]);
    toggleSel(row.id, e);
    if (row.item && !(e.ctrlKey || e.metaKey || e.shiftKey)) scrollIntoViewIfHidden(row.item);
  };

  const scrollIntoViewIfHidden = (it: RoadmapItem) => {
    const el = scrollRef.current!;
    const { x1, x2 } = LRef.current.itemX(it);
    const vw = el.clientWidth - LABEL_W;
    if (x2 < el.scrollLeft || x1 > el.scrollLeft + vw) scrollToDay(dateToDay(it.start));
  };

  const onBodyDown = (e: React.PointerEvent) => {
    if (e.button === 1 || e.button === 2) return startPan(e);
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = bodyPoint(e);
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    if (!additive) setSelection([]);
    begin({ kind: 'marquee', x0: p.x, y0: p.y, x1: p.x, y1: p.y, additive, base: additive ? store.get().selection : [] });
  };

  const onBodyDouble = (e: React.MouseEvent) => {
    const p = bodyPoint(e);
    const row = rowAtY(p.y);
    if (!row) return;
    const date = dayToDate(L.dayAt(p.x));
    const phaseId = row.phase?.id ?? null;
    applyOps(board.id, [{ op: 'add_task', name: 'Nueva tarea', start: date, end: addDays(date, 6), phaseId }], 'Añadir tarea', { select: 'created' });
  };

  const selSet = useMemo(() => new Set(selection), [selection]);
  const hitSet = useMemo(() => new Set(hits), [hits]);

  return (
    <div className={`rm-view ${inter?.kind === 'pan' ? 'panning' : ''}`} data-testid="roadmap-view">
      <div className="rm-scroll" ref={scrollRef} onContextMenu={(e) => e.preventDefault()}>
        <div className="rm-grid" style={{ gridTemplateColumns: `${LABEL_W}px ${L.width}px`, gridTemplateRows: `${HEADER_H}px ${L.height}px` }}>
          <div className="rm-corner">
            <span>Fases y tareas</span>
          </div>
          <div className="rm-header">
            <svg width={L.width} height={HEADER_H} onPointerDown={(e) => (e.button === 0 || e.button === 1) && startPan(e)}>
              <RoadmapHeader L={L} />
            </svg>
          </div>
          <div className="rm-labels">
            <svg width={LABEL_W} height={L.height}>
              <RoadmapLabels
                L={L}
                board={board}
                selected={selSet}
                hits={hitSet}
                h={{ onRowDown, onToggle: (id, collapsed) => applyOps(board.id, [{ op: 'update_phase', id, collapsed }], collapsed ? 'Plegar fase' : 'Desplegar fase') }}
              />
            </svg>
          </div>
          <div className="rm-body">
            <svg ref={bodyRef} width={L.width} height={L.height} onPointerDown={onBodyDown} onDoubleClick={onBodyDouble}>
              <RoadmapBody
                L={L}
                board={board}
                selected={selSet}
                hits={hitSet}
                currentHit={currentHit}
                interactive
                h={{
                  onItemDown,
                  onDepDown: (e, id) => {
                    e.stopPropagation();
                    if (e.button !== 0) return;
                    toggleSel(id, e);
                  },
                }}
              />
              {inter?.kind === 'connect' && (() => {
                const it = board.items.find((i) => i.id === inter.from);
                const r = it && L.rowById.get(it.id);
                if (!it || !r) return null;
                return <line className="rm-temp" x1={L.itemX(it).x2} y1={r.y + r.h / 2} x2={inter.x} y2={inter.y} />;
              })()}
              {inter?.kind === 'marquee' && (
                <rect className="marquee" x={Math.min(inter.x0, inter.x1)} y={Math.min(inter.y0, inter.y1)} width={Math.abs(inter.x1 - inter.x0)} height={Math.abs(inter.y1 - inter.y0)} />
              )}
              {(inter?.kind === 'move' || inter?.kind === 'resize') && <DragBadge board={board} inter={inter} L={L} />}
            </svg>
          </div>
        </div>
        {board.items.length === 0 && (
          <div className="empty-hint rm-empty">
            <div className="empty-title">Hoja de ruta vacía</div>
            <div>Usa <b>+ Fase</b>, <b>+ Tarea</b> y <b>+ Hito</b>, o haz doble clic en la línea temporal.</div>
            <div>Arrastra las barras para cambiar sus fechas y el punto final para crear dependencias.</div>
          </div>
        )}
      </div>
      <div className="zoom-badge">{L.ppd >= 10 ? 'Días' : L.ppd >= 4 ? 'Semanas' : 'Meses'} · {L.ppd.toFixed(1)} px/día</div>
    </div>
  );
}

function DragBadge({ board, inter, L }: { board: RoadmapBoard; inter: Extract<Inter, { kind: 'move' | 'resize' }>; L: ReturnType<typeof computeRoadmapLayout> }) {
  const id = inter.kind === 'resize' ? inter.id : [...inter.origin.keys()][0];
  const it = board.items.find((i) => i.id === id);
  const r = it && L.rowById.get(id);
  if (!it || !r) return null;
  const { x1 } = L.itemX(it);
  const txt = it.kind === 'milestone' ? it.start : `${it.start} → ${it.end} (${dateToDay(it.end) - dateToDay(it.start) + 1} d)`;
  return (
    <g pointerEvents="none">
      <rect x={x1} y={r.y - 20} width={txt.length * 6.6 + 12} height={18} rx={4} fill="#2a281f" stroke="#57523f" />
      <text x={x1 + 6} y={r.y - 7} fontSize={11} fontFamily="Consolas, monospace" fill="#ece6d0">{txt}</text>
    </g>
  );
}
