// Exportación (PNG, PDF, SVG, JSON) e importación de JSON.
import { Board, ProjectDoc } from '../../model/types';
import { newId, IdPrefix } from '../../model/util';
import { FormatError, parseProject, serializeProject } from '../../model/format';
import { buildBoard } from '../../model/structured';
import { activeBoard, commitDoc, setActiveBoard, store, toast } from '../store';
import { bridge } from '../files';
import { exportBoardSvg, svgToPng } from './exportSvg';

const safeName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '').trim() || 'Tablero';

export type ExportKind = 'png' | 'pdf' | 'svg' | 'json-board' | 'json-project';

export async function exportActive(kind: ExportKind): Promise<string | null> {
  const s = store.get();
  const b = activeBoard(s);
  if (!b) return null;
  try {
    let res: { filePath: string } | null = null;
    if (kind === 'png') {
      const svg = exportBoardSvg(b);
      const png = await svgToPng(svg);
      res = await bridge().exportFile({ defaultName: `${safeName(b.name)}.png`, kind: 'png', data: png.data });
    } else if (kind === 'svg') {
      const svg = exportBoardSvg(b);
      res = await bridge().exportFile({ defaultName: `${safeName(b.name)}.svg`, kind: 'svg', data: new TextEncoder().encode(svg.svg) });
    } else if (kind === 'pdf') {
      const svg = exportBoardSvg(b);
      res = await bridge().exportPdf({ defaultName: `${safeName(b.name)}.pdf`, svg: svg.svg, width: svg.width, height: svg.height });
    } else if (kind === 'json-board') {
      const doc: ProjectDoc = { ...s.doc, project: { ...s.doc.project, name: b.name }, boards: [b] };
      res = await bridge().exportFile({ defaultName: `${safeName(b.name)}.json`, kind: 'json', data: new TextEncoder().encode(serializeProject(doc, bridge().version)) });
    } else {
      res = await bridge().exportFile({ defaultName: `${safeName(s.doc.project.name)}.json`, kind: 'json', data: new TextEncoder().encode(serializeProject(s.doc, bridge().version)) });
    }
    if (res) toast(`Exportado: ${res.filePath.split(/[\\/]/).pop()}`);
    return res?.filePath ?? null;
  } catch (e) {
    toast(`No se pudo exportar: ${(e as Error).message}`, 'error');
    return null;
  }
}

/** Ids de todo el proyecto (para evitar duplicados al importar). */
function projectIds(doc: ProjectDoc): Set<string> {
  const ids = new Set<string>([doc.project.id]);
  for (const b of doc.boards) {
    ids.add(b.id);
    if (b.type === 'nodemap') [...b.nodes, ...b.edges, ...b.groups].forEach((x) => ids.add(x.id));
    else [...b.phases, ...b.items, ...b.dependencies].forEach((x) => ids.add(x.id));
  }
  return ids;
}

/** Da ids nuevos a los elementos que chocan con los del proyecto, actualizando las referencias. */
export function remapIds(board: Board, taken: Set<string>): Board {
  const map = new Map<string, string>();
  const fresh = (id: string, prefix: IdPrefix) => {
    if (!taken.has(id) && !map.has(id)) {
      taken.add(id);
      return id;
    }
    let n = newId(prefix);
    while (taken.has(n)) n = newId(prefix);
    taken.add(n);
    map.set(id, n);
    return n;
  };
  const r = (id: string | null) => (id === null ? null : map.get(id) ?? id);
  const b = structuredClone(board) as Board;
  b.id = fresh(b.id, 'brd');
  if (b.type === 'nodemap') {
    b.groups.forEach((g) => (g.id = fresh(g.id, 'grp')));
    b.nodes.forEach((n) => (n.id = fresh(n.id, 'nod')));
    b.edges.forEach((e) => (e.id = fresh(e.id, 'edg')));
    b.nodes.forEach((n) => (n.groupId = r(n.groupId)));
    b.edges.forEach((e) => ((e.from = r(e.from)!), (e.to = r(e.to)!)));
  } else {
    b.phases.forEach((p) => (p.id = fresh(p.id, 'phs')));
    b.items.forEach((i) => (i.id = fresh(i.id, i.kind === 'milestone' ? 'mil' : 'tsk')));
    b.dependencies.forEach((d) => (d.id = fresh(d.id, 'dep')));
    b.items.forEach((i) => (i.phaseId = r(i.phaseId)));
    b.dependencies.forEach((d) => ((d.from = r(d.from)!), (d.to = r(d.to)!)));
  }
  b.revision = 1;
  return b;
}

/**
 * Importa JSON: un proyecto HitoNexo (todos sus tableros), un tablero suelto en formato de
 * archivo, o datos estructurados como los de la API ({ type, name, nodes… }).
 */
export function importJsonText(text: string): Board[] {
  let raw: any;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw new Error(`JSON no válido: ${(e as Error).message}`);
  }
  let boards: Board[];
  if (raw && raw.format === 'hitonexo') {
    boards = parseProject(text).boards;
  } else if (raw && typeof raw === 'object' && (raw.type === 'nodemap' || raw.type === 'roadmap') && typeof raw.id === 'string' && typeof raw.revision === 'number') {
    boards = parseProject(JSON.stringify({ format: 'hitonexo', schemaVersion: 1, project: { id: 'importado', name: 'Importado' }, boards: [raw] })).boards;
  } else if (raw && typeof raw === 'object' && (raw.type === 'nodemap' || raw.type === 'roadmap')) {
    const built = buildBoard(raw);
    if (!built.ok) throw new FormatError(built.errors.map((e) => `${e.path ? e.path + ': ' : ''}${e.message}`));
    boards = [built.board];
  } else {
    throw new Error('El JSON no es un proyecto HitoNexo ni un tablero (falta "format": "hitonexo" o "type": "nodemap" | "roadmap").');
  }
  if (!boards.length) throw new Error('El JSON no contiene tableros.');
  return boards;
}

export async function importJson() {
  try {
    const res = await bridge().importDialog();
    if (!res) return;
    const incoming = importJsonText(res.content);
    const s = store.get();
    const taken = projectIds(s.doc);
    const boards = incoming.map((b) => remapIds(b, taken));
    commitDoc(`Importar ${boards.length === 1 ? `«${boards[0].name}»` : `${boards.length} tableros`}`, { ...s.doc, boards: [...s.doc.boards, ...boards] }, { activeBoardId: boards[0].id, selection: [] });
    setActiveBoard(boards[0].id);
    toast(`Importado${boards.length > 1 ? 's' : ''}: ${boards.map((b) => b.name).join(', ')}`);
  } catch (e) {
    toast(`No se pudo importar: ${(e as Error).message}`, 'error');
  }
}
