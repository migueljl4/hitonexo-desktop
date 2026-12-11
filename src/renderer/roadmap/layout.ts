// Geometría de la línea temporal: filas, rango de fechas y conversión día ↔ píxel.
// La comparten la vista interactiva y la exportación a PNG/PDF.
import { Phase, RoadmapBoard, RoadmapItem } from '../../model/types';
import { dateToDay, isValidDate, todayISO } from '../../model/util';

export const LABEL_W = 280;
export const HEADER_H = 52;
export const PHASE_ROW_H = 32;
export const ITEM_ROW_H = 34;
export const BAR_H = 20;
export const NO_PHASE_ID = '__sin_fase__';

export interface Row {
  kind: 'phase' | 'item';
  id: string;
  y: number;
  h: number;
  phase: Phase | null;
  item?: RoadmapItem;
}

export interface RoadmapLayout {
  rows: Row[];
  rowById: Map<string, Row>;
  startDay: number;
  endDay: number;
  ppd: number;
  width: number;
  height: number;
  x: (day: number) => number;
  dayAt: (x: number) => number;
  itemX: (it: RoadmapItem) => { x1: number; x2: number; cx: number };
}

export function phaseColor(board: RoadmapBoard, it: RoadmapItem): string {
  return it.color ?? board.phases.find((p) => p.id === it.phaseId)?.color ?? '#9aa5b1';
}

export function computeRoadmapLayout(board: RoadmapBoard, ppd: number, minWidth = 0): RoadmapLayout {
  const rows: Row[] = [];
  let y = 0;
  const addPhase = (phase: Phase | null, items: RoadmapItem[], collapsed: boolean) => {
    rows.push({ kind: 'phase', id: phase?.id ?? NO_PHASE_ID, y, h: PHASE_ROW_H, phase });
    y += PHASE_ROW_H;
    if (collapsed) return;
    for (const it of items) {
      rows.push({ kind: 'item', id: it.id, y, h: ITEM_ROW_H, phase, item: it });
      y += ITEM_ROW_H;
    }
  };
  for (const ph of board.phases) addPhase(ph, board.items.filter((i) => i.phaseId === ph.id), !!ph.collapsed);
  const loose = board.items.filter((i) => !i.phaseId || !board.phases.some((p) => p.id === i.phaseId));
  if (loose.length || !board.phases.length) addPhase(null, loose, false);

  const valid = board.items.filter((i) => isValidDate(i.start) && isValidDate(i.end));
  let startDay: number, endDay: number;
  if (valid.length) {
    startDay = Math.min(...valid.map((i) => dateToDay(i.start))) - 7;
    endDay = Math.max(...valid.map((i) => dateToDay(i.end))) + 21;
  } else {
    const t = dateToDay(todayISO());
    startDay = t - 7;
    endDay = t + 56;
  }
  startDay -= (((startDay + 3) % 7) + 7) % 7; // empieza en lunes
  endDay = Math.max(endDay, startDay + 42, startDay + Math.ceil(minWidth / ppd));

  const x = (day: number) => (day - startDay) * ppd;
  const dayAt = (px: number) => Math.floor(px / ppd) + startDay;
  const itemX = (it: RoadmapItem) => {
    const s = x(dateToDay(it.start));
    if (it.kind === 'milestone') {
      const cx = s + ppd / 2;
      return { x1: cx - 9, x2: cx + 9, cx };
    }
    const e = x(dateToDay(it.end) + 1);
    return { x1: s, x2: e, cx: (s + e) / 2 };
  };
  return {
    rows,
    rowById: new Map(rows.map((r) => [r.id, r])),
    startDay,
    endDay,
    ppd,
    width: (endDay - startDay + 1) * ppd,
    height: Math.max(y, 1),
    x,
    dayAt,
    itemX,
  };
}
