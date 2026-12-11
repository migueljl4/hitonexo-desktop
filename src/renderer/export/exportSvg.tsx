// Exportación visual: genera un SVG autónomo con el tablero COMPLETO (no solo lo visible),
// que luego se convierte a PNG (en la ventana) o a PDF (en el proceso principal).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Board, MapNode, NodeMapBoard, RoadmapBoard } from '../../model/types';
import { boundsOf, edgeEndpoints, Pt } from '../geometry';
import { groupRects } from '../components/NodeMapView';
import { computeRoadmapLayout, HEADER_H, LABEL_W } from '../roadmap/layout';
import { C, RoadmapBody, RoadmapHeader, RoadmapLabels } from '../roadmap/RoadmapSvg';

export interface ExportedSvg {
  svg: string;
  width: number;
  height: number;
  /** Desplazamiento aplicado a las coordenadas del tablero (para localizar elementos en la imagen). */
  offset: Pt;
}

const SANS = "'Segoe UI', system-ui, 'Noto Sans', 'DejaVu Sans', sans-serif";
const MONO = "'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace";
const PAD = 40;
const TITLE_H = 44;

export function exportBoardSvg(board: Board): ExportedSvg {
  return board.type === 'nodemap' ? exportNodeMap(board) : exportRoadmap(board);
}

function wrap(text: string, maxWidth: number, fontSize: number, maxLines: number, charW = 0.56): string[] {
  const perLine = Math.max(4, Math.floor(maxWidth / (fontSize * charW)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= perLine) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w.length > perLine ? w.slice(0, perLine - 1) + '…' : w;
    }
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] = lines[maxLines - 1].replace(/.?$/, '…');
  return lines;
}

function Title({ text, width }: { text: string; width: number }) {
  return (
    <g>
      <text x={PAD} y={30} fontFamily={MONO} fontSize={14} fontWeight={700} fill={C.accent} letterSpacing="0.08em">
        {text.toUpperCase()}
      </text>
      <text x={width - PAD} y={30} fontFamily={MONO} fontSize={10} fill={C.muted} textAnchor="end">
        HitoNexo · {new Date().toLocaleDateString('es-ES')}
      </text>
    </g>
  );
}

function StaticNode({ n }: { n: MapNode }) {
  const { x, y, width: w, height: h, color } = n;
  const common = { fill: '#1a1913', stroke: color, strokeWidth: 1.5 };
  let shape: React.ReactNode;
  let inset = 12;
  if (n.shape === 'ellipse') (shape = <ellipse {...common} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />), (inset = 22);
  else if (n.shape === 'diamond') (shape = <polygon {...common} points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} />), (inset = 40);
  else shape = <rect {...common} x={x} y={y} width={w} height={h} rx={n.shape === 'rounded' ? 10 : 2} />;
  const inner = w - inset * 2;
  const label = wrap(n.label || ' ', inner, 14, 3, 0.6);
  const text = n.text ? wrap(n.text, inner, 10.5, 2, 0.62) : [];
  const total = label.length * 17 + (text.length ? 3 + text.length * 13 : 0);
  let ty = y + h / 2 - total / 2 + 13;
  return (
    <g data-node-id={n.id}>
      {shape}
      {label.map((l, i) => (
        <text key={`l${i}`} x={x + w / 2} y={ty + i * 17} textAnchor="middle" fontFamily={SANS} fontSize={14} fontWeight={700} fill={C.text}>
          {l}
        </text>
      ))}
      {text.map((l, i) => (
        <text key={`t${i}`} x={x + w / 2} y={ty + label.length * 17 + 3 + i * 13 - 2} textAnchor="middle" fontFamily={MONO} fontSize={10.5} fill={C.muted}>
          {l}
        </text>
      ))}
    </g>
  );
}

function exportNodeMap(board: NodeMapBoard): ExportedSvg {
  const gRects = groupRects(board);
  const all = [...board.nodes, ...gRects.values()];
  const b = boundsOf(all) ?? { x: 0, y: 0, width: 200, height: 100 };
  // Las etiquetas de las conexiones pueden sobresalir un poco: margen extra.
  const width = Math.ceil(b.width + PAD * 2);
  const height = Math.ceil(b.height + PAD * 2 + TITLE_H);
  const offset = { x: PAD - b.x, y: PAD + TITLE_H - b.y };
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M0,0 L10,5 L0,10 z" fill="#cfc6a4" />
        </marker>
      </defs>
      <rect width={width} height={height} fill={C.bg} />
      <Title text={board.name} width={width} />
      <g transform={`translate(${offset.x} ${offset.y})`}>
        {board.groups.map((g) => {
          const r = gRects.get(g.id);
          if (!r) return null;
          const tabW = Math.min(r.width, Math.max(60, g.label.length * 7.4 + 22));
          return (
            <g key={g.id}>
              <rect x={r.x} y={r.y} width={r.width} height={r.height} rx={12} fill={g.color} fillOpacity={0.07} stroke={g.color} strokeWidth={1.2} strokeDasharray="6 4" />
              <rect x={r.x} y={r.y} width={tabW} height={24} rx={8} fill="#26241b" stroke={g.color} />
              <text x={r.x + 11} y={r.y + 16} fontFamily={MONO} fontSize={11} fill={C.text} letterSpacing="0.06em">
                {g.label.toUpperCase()}
              </text>
            </g>
          );
        })}
        {board.edges.map((e) => {
          const a = byId.get(e.from);
          const c = byId.get(e.to);
          if (!a || !c) return null;
          let p: Pt, q: Pt, d: string, mid: Pt;
          if (a.id === c.id) {
            p = { x: a.x + a.width, y: a.y + a.height / 2 };
            q = { x: a.x + a.width / 2, y: a.y };
            d = `M ${p.x} ${p.y} C ${p.x + 60} ${p.y} ${q.x} ${q.y - 60} ${q.x} ${q.y}`;
            mid = { x: p.x + 30, y: q.y - 30 };
          } else {
            [p, q] = edgeEndpoints(a, c);
            d = `M ${p.x} ${p.y} L ${q.x} ${q.y}`;
            mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
          }
          const lw = e.label ? Math.min(220, e.label.length * 6.6 + 16) : 0;
          return (
            <g key={e.id}>
              <path d={d} fill="none" stroke="#cfc6a4" strokeWidth={1.6} strokeDasharray={e.style === 'dashed' ? '7 5' : undefined} markerEnd={e.arrow !== 'none' ? 'url(#a)' : undefined} markerStart={e.arrow === 'both' ? 'url(#a)' : undefined} />
              {e.label && (
                <g>
                  <rect x={mid.x - lw / 2} y={mid.y - 10} width={lw} height={20} rx={10} fill="#17160f" stroke="#8f8768" />
                  <text x={mid.x} y={mid.y + 4} textAnchor="middle" fontFamily={MONO} fontSize={11} fill={C.text}>
                    {e.label.length > 32 ? e.label.slice(0, 31) + '…' : e.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}
        {board.nodes.map((n) => (
          <StaticNode key={n.id} n={n} />
        ))}
      </g>
    </svg>,
  );
  return { svg: markup, width, height, offset };
}

function exportRoadmap(board: RoadmapBoard): ExportedSvg {
  // Escala que muestre todo el plan con un ancho razonable (entre ~900 y ~4000 px).
  const L0 = computeRoadmapLayout(board, 1);
  const days = L0.endDay - L0.startDay + 1;
  const ppd = Math.max(4, Math.min(24, 3200 / days));
  const L = computeRoadmapLayout(board, ppd);
  const width = Math.ceil(LABEL_W + L.width + PAD * 2);
  const height = Math.ceil(HEADER_H + L.height + PAD * 2 + TITLE_H);
  const empty = new Set<string>();
  const ox = PAD, oy = PAD + TITLE_H;
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={C.bg} />
      <Title text={board.name} width={width} />
      <g transform={`translate(${ox} ${oy})`}>
        <rect x={0} y={0} width={LABEL_W} height={HEADER_H} fill={C.panel} />
        <text x={14} y={HEADER_H - 10} fontFamily={MONO} fontSize={11} fill={C.muted} letterSpacing="0.08em">FASES Y TAREAS</text>
        <g transform={`translate(${LABEL_W} 0)`}>
          <RoadmapHeader L={L} />
        </g>
        <g transform={`translate(0 ${HEADER_H})`}>
          <RoadmapLabels L={L} board={board} selected={empty} />
        </g>
        <g transform={`translate(${LABEL_W} ${HEADER_H})`}>
          <RoadmapBody L={L} board={board} selected={empty} />
        </g>
        <rect x={0} y={0} width={LABEL_W + L.width} height={HEADER_H + L.height} fill="none" stroke={C.lineStrong} />
      </g>
    </svg>,
  );
  return { svg: markup, width, height, offset: { x: ox + LABEL_W, y: oy + HEADER_H } };
}

/** Convierte el SVG a PNG en la propia ventana. Escala 2× salvo que la imagen sea enorme. */
export async function svgToPng(svg: ExportedSvg, scale = 2): Promise<{ data: Uint8Array; width: number; height: number; scale: number }> {
  const MAX_SIDE = 16000;
  const MAX_AREA = 120e6;
  let s = Math.min(scale, MAX_SIDE / svg.width, MAX_SIDE / svg.height, Math.sqrt(MAX_AREA / (svg.width * svg.height)));
  s = Math.max(0.1, s);
  const w = Math.round(svg.width * s);
  const h = Math.round(svg.height * s);
  const url = URL.createObjectURL(new Blob([svg.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('No se pudo dibujar el tablero.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo generar el PNG.'))), 'image/png'));
    return { data: new Uint8Array(await blob.arrayBuffer()), width: w, height: h, scale: s };
  } finally {
    URL.revokeObjectURL(url);
  }
}
