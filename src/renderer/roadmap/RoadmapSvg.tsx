// Dibujo SVG de la línea temporal. Se usa tanto en la vista interactiva como en la exportación,
// por eso los colores van como atributos (no dependen de la hoja de estilos).
import React from 'react';
import { RoadmapBoard, RoadmapItem } from '../../model/types';
import { dateToDay, dayToDate, todayISO } from '../../model/util';
import { BAR_H, HEADER_H, LABEL_W, phaseColor, RoadmapLayout, Row } from './layout';

export const C = {
  bg: '#12110d',
  panel: '#1a1913',
  line: '#2b2920',
  lineStrong: '#3a372b',
  text: '#ece6d0',
  muted: '#9c9580',
  accent: '#e8c547',
  danger: '#e5604f',
  weekend: 'rgba(255,255,255,0.025)',
};
const MONO = "'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace";
const SANS = "'Segoe UI', system-ui, 'Noto Sans', sans-serif";
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const STATUS_LABEL: Record<string, string> = { todo: 'Pendiente', in_progress: 'En curso', done: 'Hecha', blocked: 'Bloqueada' };

function monthStarts(L: RoadmapLayout): number[] {
  const out: number[] = [];
  const d = new Date(L.startDay * 86400000);
  let y = d.getUTCFullYear(), m = d.getUTCMonth();
  for (;;) {
    const day = Math.round(Date.UTC(y, m, 1) / 86400000);
    if (day > L.endDay) break;
    if (day >= L.startDay) out.push(day);
    m++;
    if (m > 11) (m = 0), y++;
  }
  return out;
}

export function RoadmapHeader({ L }: { L: RoadmapLayout }) {
  const months = monthStarts(L);
  const today = dateToDay(todayISO());
  const ticks: React.ReactNode[] = [];
  for (let d = L.startDay; d <= L.endDay; d++) {
    const dow = (((d + 3) % 7) + 7) % 7; // 0 = lunes
    const x = L.x(d);
    if (L.ppd >= 16) {
      ticks.push(
        <text key={d} x={x + L.ppd / 2} y={42} textAnchor="middle" fontSize={10} fontFamily={MONO} fill={dow >= 5 ? '#6f6a58' : C.muted}>
          {+dayToDate(d).slice(8)}
        </text>,
      );
    } else if (L.ppd >= 4 && dow === 0) {
      ticks.push(
        <g key={d}>
          <line x1={x} x2={x} y1={30} y2={HEADER_H} stroke={C.line} />
          <text x={x + 3} y={44} fontSize={10} fontFamily={MONO} fill={C.muted}>{+dayToDate(d).slice(8)}</text>
        </g>,
      );
    }
  }
  return (
    <g>
      <rect x={0} y={0} width={L.width} height={HEADER_H} fill={C.panel} />
      {months.map((d) => {
        const dt = dayToDate(d);
        return (
          <g key={d}>
            <line x1={L.x(d)} x2={L.x(d)} y1={0} y2={HEADER_H} stroke={C.lineStrong} />
            <text x={L.x(d) + 6} y={18} fontSize={11} fontFamily={MONO} fill={C.accent} style={{ textTransform: 'uppercase' }}>
              {MONTHS[+dt.slice(5, 7) - 1].toUpperCase()} {dt.slice(0, 4)}
            </text>
          </g>
        );
      })}
      {ticks}
      {today >= L.startDay && today <= L.endDay && (
        <g>
          <rect x={L.x(today) + L.ppd / 2 - 18} y={HEADER_H - 14} width={36} height={13} rx={3} fill={C.danger} />
          <text x={L.x(today) + L.ppd / 2} y={HEADER_H - 4} textAnchor="middle" fontSize={9} fontFamily={MONO} fill="#fff">HOY</text>
        </g>
      )}
      <line x1={0} x2={L.width} y1={HEADER_H - 0.5} y2={HEADER_H - 0.5} stroke={C.lineStrong} />
    </g>
  );
}

export interface LabelHandlers {
  onRowDown?: (e: React.PointerEvent, row: Row) => void;
  onToggle?: (phaseId: string, collapsed: boolean) => void;
}

export function RoadmapLabels({ L, board, selected, hits, h }: { L: RoadmapLayout; board: RoadmapBoard; selected: Set<string>; hits?: Set<string>; h?: LabelHandlers }) {
  return (
    <g>
      <rect x={0} y={0} width={LABEL_W} height={L.height} fill={C.panel} />
      {L.rows.map((r) => {
        const sel = selected.has(r.id);
        const hit = hits?.has(r.id);
        if (r.kind === 'phase') {
          const color = r.phase?.color ?? '#9aa5b1';
          const count = board.items.filter((i) => (r.phase ? i.phaseId === r.phase.id : !i.phaseId || !board.phases.some((p) => p.id === i.phaseId))).length;
          return (
            <g key={r.id} className="rm-row rm-phase-row" data-row-id={r.id} onPointerDown={h?.onRowDown && ((e) => h.onRowDown!(e, r))}>
              <rect x={0} y={r.y} width={LABEL_W} height={r.h} fill={sel ? 'rgba(232,197,71,0.16)' : hit ? 'rgba(232,197,71,0.08)' : '#201f17'} />
              <rect x={0} y={r.y} width={4} height={r.h} fill={color} />
              {r.phase && (
                <text
                  className="rm-caret"
                  x={14}
                  y={r.y + 20}
                  fontSize={11}
                  fill={C.muted}
                  onPointerDown={h?.onToggle && ((e) => (e.stopPropagation(), h.onToggle!(r.phase!.id, !r.phase!.collapsed)))}
                >
                  {r.phase.collapsed ? '▶' : '▼'}
                </text>
              )}
              <text x={r.phase ? 30 : 14} y={r.y + 20} fontSize={12} fontWeight={700} fontFamily={MONO} fill={color} letterSpacing="0.06em">
                {clip((r.phase?.name ?? 'Sin fase').toUpperCase(), 26)}
              </text>
              <text x={LABEL_W - 12} y={r.y + 20} fontSize={10} fontFamily={MONO} fill={C.muted} textAnchor="end">{count}</text>
              <line x1={0} x2={LABEL_W} y1={r.y + r.h - 0.5} y2={r.y + r.h - 0.5} stroke={C.line} />
            </g>
          );
        }
        const it = r.item!;
        return (
          <g key={r.id} className="rm-row rm-item-row" data-row-id={r.id} onPointerDown={h?.onRowDown && ((e) => h.onRowDown!(e, r))}>
            <rect x={0} y={r.y} width={LABEL_W} height={r.h} fill={sel ? 'rgba(232,197,71,0.16)' : hit ? 'rgba(232,197,71,0.08)' : C.panel} />
            <text x={22} y={r.y + 21} fontSize={11} fill={phaseColor(board, it)}>{it.kind === 'milestone' ? '◆' : '▬'}</text>
            <text x={40} y={r.y + 21} fontSize={12.5} fontFamily={SANS} fill={it.status === 'done' ? C.muted : C.text} textDecoration={it.status === 'done' ? 'line-through' : undefined}>
              {clip(it.name || '(sin nombre)', 30)}
            </text>
            {it.status === 'blocked' && <text x={LABEL_W - 12} y={r.y + 21} fontSize={11} fill={C.danger} textAnchor="end">⚠</text>}
            <line x1={0} x2={LABEL_W} y1={r.y + r.h - 0.5} y2={r.y + r.h - 0.5} stroke={C.line} />
          </g>
        );
      })}
      <line x1={LABEL_W - 0.5} x2={LABEL_W - 0.5} y1={0} y2={L.height} stroke={C.lineStrong} />
    </g>
  );
}

export interface BodyHandlers {
  onItemDown?: (e: React.PointerEvent, it: RoadmapItem, part: 'move' | 'start' | 'end' | 'connect') => void;
  onDepDown?: (e: React.PointerEvent, depId: string) => void;
}

export function RoadmapBody({ L, board, selected, hits, currentHit, h, interactive }: {
  L: RoadmapLayout; board: RoadmapBoard; selected: Set<string>; hits?: Set<string>; currentHit?: string; h?: BodyHandlers; interactive?: boolean;
}) {
  const grid: React.ReactNode[] = [];
  for (let d = L.startDay; d <= L.endDay; d++) {
    const dow = (((d + 3) % 7) + 7) % 7;
    if (L.ppd >= 8 && dow >= 5) grid.push(<rect key={`w${d}`} x={L.x(d)} y={0} width={L.ppd} height={L.height} fill={C.weekend} />);
    if (dow === 0 && L.ppd >= 4) grid.push(<line key={`l${d}`} x1={L.x(d)} x2={L.x(d)} y1={0} y2={L.height} stroke={C.line} />);
  }
  for (const m of monthStarts(L)) grid.push(<line key={`m${m}`} x1={L.x(m)} x2={L.x(m)} y1={0} y2={L.height} stroke={C.lineStrong} />);
  const today = dateToDay(todayISO());
  const itemById = new Map(board.items.map((i) => [i.id, i]));

  return (
    <g>
      <rect x={0} y={0} width={L.width} height={L.height} fill={C.bg} />
      {L.rows.filter((r) => r.kind === 'phase').map((r) => (
        <rect key={`b${r.id}`} x={0} y={r.y} width={L.width} height={r.h} fill={r.phase?.color ?? '#9aa5b1'} opacity={0.06} />
      ))}
      {grid}
      {L.rows.map((r) => (
        <line key={`r${r.id}`} x1={0} x2={L.width} y1={r.y + r.h - 0.5} y2={r.y + r.h - 0.5} stroke={C.line} opacity={0.6} />
      ))}
      {L.rows.filter((r) => r.kind === 'item' && selected.has(r.id)).map((r) => (
        <rect key={`s${r.id}`} x={0} y={r.y} width={L.width} height={r.h} fill="rgba(232,197,71,0.06)" />
      ))}
      {today >= L.startDay && today <= L.endDay && (
        <line x1={L.x(today) + L.ppd / 2} x2={L.x(today) + L.ppd / 2} y1={0} y2={L.height} stroke={C.danger} strokeWidth={1.5} strokeDasharray="4 3" opacity={0.8} />
      )}
      <defs>
        <marker id="rm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L10,5 L0,10 z" fill="#cfc6a4" />
        </marker>
        <marker id="rm-arrow-bad" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L10,5 L0,10 z" fill={C.danger} />
        </marker>
        <marker id="rm-arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L10,5 L0,10 z" fill={C.accent} />
        </marker>
      </defs>
      <g>
        {board.dependencies.map((d) => {
          const a = itemById.get(d.from);
          const b = itemById.get(d.to);
          const ra = L.rowById.get(d.from);
          const rb = L.rowById.get(d.to);
          if (!a || !b || !ra || !rb) return null;
          const x1 = L.itemX(a).x2;
          const y1 = ra.y + ra.h / 2;
          const x2 = L.itemX(b).x1;
          const y2 = rb.y + rb.h / 2;
          const bad = dateToDay(b.start) <= dateToDay(a.end) && !(a.kind === 'milestone' && b.start === a.end);
          const sel = selected.has(d.id);
          let path: string;
          if (x2 - x1 >= 20) path = `M ${x1} ${y1} H ${x1 + 10} V ${y2} H ${x2}`;
          else {
            const ym = y2 > y1 ? rb.y - 0.5 : rb.y + rb.h + 0.5;
            path = `M ${x1} ${y1} H ${x1 + 10} V ${ym} H ${x2 - 12} V ${y2} H ${x2}`;
          }
          const stroke = sel ? C.accent : bad ? C.danger : '#cfc6a4';
          return (
            <g key={d.id} className="rm-dep" data-dep-id={d.id} onPointerDown={h?.onDepDown && ((e) => h.onDepDown!(e, d.id))}>
              {interactive && <path d={path} stroke="transparent" strokeWidth={12} fill="none" />}
              <path d={path} stroke={stroke} strokeWidth={sel ? 2.2 : 1.4} fill="none" strokeDasharray={bad ? '5 3' : undefined} markerEnd={`url(#${sel ? 'rm-arrow-sel' : bad ? 'rm-arrow-bad' : 'rm-arrow'})`} opacity={0.9} />
            </g>
          );
        })}
      </g>
      {L.rows.filter((r) => r.kind === 'item').map((r) => (
        <ItemBar key={r.id} L={L} row={r} board={board} selected={selected.has(r.id)} hit={hits?.has(r.id) ? (currentHit === r.id ? 2 : 1) : 0} h={h} interactive={interactive} />
      ))}
    </g>
  );
}

function ItemBar({ L, row, board, selected, hit, h, interactive }: { L: RoadmapLayout; row: Row; board: RoadmapBoard; selected: boolean; hit: number; h?: BodyHandlers; interactive?: boolean }) {
  const it = row.item!;
  const color = phaseColor(board, it);
  const { x1, x2, cx } = L.itemX(it);
  const cy = row.y + row.h / 2;
  const down = (part: 'move' | 'start' | 'end' | 'connect') => h?.onItemDown && ((e: React.PointerEvent) => h.onItemDown!(e, it, part));
  const stroke = selected ? C.accent : it.status === 'blocked' ? C.danger : color;
  const label = it.name || '(sin nombre)';
  const ring = hit ? <rect x={x1 - 5} y={cy - BAR_H / 2 - 5} width={x2 - x1 + 10} height={BAR_H + 10} rx={8} fill="none" stroke={C.accent} strokeWidth={hit === 2 ? 2 : 1} strokeDasharray="3 2" /> : null;
  if (it.kind === 'milestone') {
    const s = 9;
    return (
      <g className={`rm-item rm-milestone ${selected ? 'selected' : ''}`} data-item-id={it.id}>
        {ring}
        <polygon
          className="rm-move"
          points={`${cx},${cy - s} ${cx + s},${cy} ${cx},${cy + s} ${cx - s},${cy}`}
          fill={it.status === 'done' ? color : C.bg}
          stroke={stroke}
          strokeWidth={selected ? 2.5 : 2}
          onPointerDown={down('move')}
        />
        <text x={cx + 14} y={cy + 4} fontSize={12} fontFamily={SANS} fill={C.text} pointerEvents="none">{label}</text>
        <text x={cx + 14 + label.length * 6.6 + 8} y={cy + 4} fontSize={10} fontFamily={MONO} fill={C.muted} pointerEvents="none">{shortDate(it.start)}</text>
        {interactive && <circle className="rm-connect" cx={cx + s + 0.5} cy={cy} r={5} onPointerDown={down('connect')} style={{ ['--c' as string]: color }} />}
      </g>
    );
  }
  const w = Math.max(2, x2 - x1);
  const prog = Math.max(0, Math.min(100, it.progress)) / 100;
  const inside = w > label.length * 6.8 + 16;
  return (
    <g className={`rm-item rm-task ${selected ? 'selected' : ''}`} data-item-id={it.id}>
      {ring}
      <rect className="rm-move" x={x1} y={cy - BAR_H / 2} width={w} height={BAR_H} rx={5} fill={color} fillOpacity={0.22} stroke={stroke} strokeWidth={selected ? 2.2 : 1.3} onPointerDown={down('move')} />
      {prog > 0 && <rect x={x1} y={cy - BAR_H / 2} width={w * prog} height={BAR_H} rx={5} fill={color} fillOpacity={0.6} pointerEvents="none" />}
      <text x={inside ? x1 + 8 : x2 + 8} y={cy + 4} fontSize={12} fontFamily={SANS} fill={inside ? C.text : C.text} fontWeight={600} pointerEvents="none">
        {it.status === 'done' ? '✓ ' : ''}
        {label}
      </text>
      {interactive && (
        <>
          <rect className="rm-resize" x={x1 - 3} y={cy - BAR_H / 2} width={7} height={BAR_H} fill="transparent" onPointerDown={down('start')} />
          <rect className="rm-resize" x={x2 - 4} y={cy - BAR_H / 2} width={7} height={BAR_H} fill="transparent" onPointerDown={down('end')} />
          <circle className="rm-connect" cx={x2 + 9} cy={cy} r={5} onPointerDown={down('connect')} style={{ ['--c' as string]: color }} />
        </>
      )}
    </g>
  );
}

function shortDate(s: string) {
  return `${+s.slice(8)} ${MONTHS[+s.slice(5, 7) - 1]}`;
}

function clip(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export type { RoadmapItem };
