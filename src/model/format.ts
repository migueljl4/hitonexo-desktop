// Lectura, validación y escritura del formato .hitonexo (JSON).
import {
  Board, FORMAT_NAME, ITEM_STATUSES, MapEdge, MapGroup, MapNode, NODE_SHAPES, NodeMapBoard,
  PALETTE, ProjectDoc, RoadmapBoard, SCHEMA_VERSION,
} from './types';
import { isColor, isValidDate, isValidId, newId, dateToDay } from './util';

export class FormatError extends Error {
  constructor(public problems: string[]) {
    super(`El archivo no es un proyecto HitoNexo válido:\n- ${problems.slice(0, 12).join('\n- ')}`);
  }
}

export function newProject(name = 'Proyecto sin título'): ProjectDoc {
  const now = new Date().toISOString();
  return {
    format: FORMAT_NAME,
    schemaVersion: SCHEMA_VERSION,
    project: { id: newId('prj'), name, createdAt: now, updatedAt: now },
    boards: [newNodeMapBoard('Mapa 1')],
  };
}

export function newNodeMapBoard(name: string): NodeMapBoard {
  return { id: newId('brd'), type: 'nodemap', name, revision: 1, nodes: [], groups: [], edges: [] };
}

export function newRoadmapBoard(name: string): RoadmapBoard {
  return { id: newId('brd'), type: 'roadmap', name, revision: 1, phases: [], items: [], dependencies: [] };
}

/** Serializa el proyecto con formato estable y legible (2 espacios, salto final). */
export function serializeProject(doc: ProjectDoc, appVersion: string): string {
  const out: ProjectDoc = {
    format: FORMAT_NAME,
    schemaVersion: SCHEMA_VERSION,
    app: { name: 'HitoNexo', version: appVersion },
    project: { ...doc.project, updatedAt: new Date().toISOString() },
    boards: doc.boards,
  };
  return JSON.stringify(out, null, 2) + '\n';
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * Valida y normaliza el contenido de un archivo .hitonexo. Los campos opcionales
 * ausentes reciben su valor por defecto; los errores estructurales lanzan FormatError.
 */
export function parseProject(text: string): ProjectDoc {
  let raw: any;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw new FormatError([`JSON no válido: ${(e as Error).message}`]);
  }
  const p: string[] = [];
  if (!raw || typeof raw !== 'object') throw new FormatError(['La raíz debe ser un objeto JSON.']);
  if (raw.format !== FORMAT_NAME) p.push(`"format" debe ser "${FORMAT_NAME}".`);
  if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) p.push('"schemaVersion" debe ser un entero positivo.');
  else if (raw.schemaVersion > SCHEMA_VERSION)
    p.push(`El archivo usa la versión de esquema ${raw.schemaVersion}, más reciente que la que admite esta versión de HitoNexo (${SCHEMA_VERSION}).`);
  if (!raw.project || typeof raw.project !== 'object') p.push('Falta el objeto "project".');
  if (!Array.isArray(raw.boards)) p.push('"boards" debe ser una lista.');
  if (p.length) throw new FormatError(p);

  const now = new Date().toISOString();
  const project = {
    id: isValidId(raw.project.id) ? raw.project.id : newId('prj'),
    name: str(raw.project.name, 'Proyecto sin título'),
    createdAt: str(raw.project.createdAt, now),
    updatedAt: str(raw.project.updatedAt, now),
  };

  const seen = new Set<string>();
  const checkId = (id: unknown, where: string) => {
    if (!isValidId(id)) p.push(`${where}: identificador no válido (${JSON.stringify(id)}).`);
    else if (seen.has(id)) p.push(`${where}: identificador duplicado "${id}".`);
    else seen.add(id);
  };

  const boards: Board[] = [];
  raw.boards.forEach((b: any, bi: number) => {
    const where = `boards[${bi}]`;
    if (!b || typeof b !== 'object') return void p.push(`${where}: debe ser un objeto.`);
    checkId(b.id, where);
    const revision = Number.isInteger(b.revision) && b.revision > 0 ? b.revision : 1;
    if (b.type === 'nodemap') boards.push(parseNodeMap(b, where, revision, checkId, p));
    else if (b.type === 'roadmap') boards.push(parseRoadmap(b, where, revision, checkId, p));
    else p.push(`${where}: tipo de tablero desconocido ${JSON.stringify(b.type)}.`);
  });
  if (p.length) throw new FormatError(p);
  return { format: FORMAT_NAME, schemaVersion: SCHEMA_VERSION, app: raw.app, project, boards };
}

function parseNodeMap(b: any, where: string, revision: number, checkId: (id: unknown, w: string) => void, p: string[]): NodeMapBoard {
  const groups: MapGroup[] = (Array.isArray(b.groups) ? b.groups : []).map((g: any, i: number) => {
    checkId(g?.id, `${where}.groups[${i}]`);
    return { id: g?.id, label: str(g?.label), color: isColor(g?.color) ? g.color : PALETTE[6] };
  });
  const groupIds = new Set(groups.map((g) => g.id));
  const nodes: MapNode[] = (Array.isArray(b.nodes) ? b.nodes : []).map((n: any, i: number) => {
    const w = `${where}.nodes[${i}]`;
    checkId(n?.id, w);
    if (typeof n?.x !== 'number' || typeof n?.y !== 'number') p.push(`${w}: "x" e "y" deben ser números.`);
    const groupId = typeof n?.groupId === 'string' && groupIds.has(n.groupId) ? n.groupId : null;
    return {
      id: n?.id,
      label: str(n?.label),
      text: str(n?.text),
      x: num(n?.x, 0),
      y: num(n?.y, 0),
      width: Math.max(40, num(n?.width, 180)),
      height: Math.max(30, num(n?.height, 72)),
      color: isColor(n?.color) ? n.color : PALETTE[0],
      shape: NODE_SHAPES.includes(n?.shape) ? n.shape : 'rounded',
      groupId,
    };
  });
  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: MapEdge[] = (Array.isArray(b.edges) ? b.edges : []).map((e: any, i: number) => {
    const w = `${where}.edges[${i}]`;
    checkId(e?.id, w);
    if (!nodeIds.has(e?.from)) p.push(`${w}: "from" apunta a un nodo inexistente (${JSON.stringify(e?.from)}).`);
    if (!nodeIds.has(e?.to)) p.push(`${w}: "to" apunta a un nodo inexistente (${JSON.stringify(e?.to)}).`);
    return {
      id: e?.id,
      from: e?.from,
      to: e?.to,
      label: str(e?.label),
      style: e?.style === 'dashed' ? 'dashed' : 'solid',
      arrow: ['end', 'both', 'none'].includes(e?.arrow) ? e.arrow : 'end',
    };
  });
  return { id: b.id, type: 'nodemap', name: str(b.name, 'Mapa'), revision, nodes, groups, edges };
}

// El editor de hojas de ruta llega en la fase 2; aquí ya se valida y conserva su contenido
// para que un archivo con hojas de ruta pueda abrirse y guardarse sin perder datos.
function parseRoadmap(b: any, where: string, revision: number, checkId: (id: unknown, w: string) => void, p: string[]): RoadmapBoard {
  const phases = (Array.isArray(b.phases) ? b.phases : []).map((ph: any, i: number) => {
    checkId(ph?.id, `${where}.phases[${i}]`);
    return { id: ph?.id, name: str(ph?.name), color: isColor(ph?.color) ? ph.color : PALETTE[1], ...(ph?.collapsed ? { collapsed: true } : {}) };
  });
  const phaseIds = new Set(phases.map((x: any) => x.id));
  const items = (Array.isArray(b.items) ? b.items : []).map((it: any, i: number) => {
    const w = `${where}.items[${i}]`;
    checkId(it?.id, w);
    if (!isValidDate(it?.start)) p.push(`${w}: fecha de inicio no válida (${JSON.stringify(it?.start)}).`);
    if (!isValidDate(it?.end)) p.push(`${w}: fecha de fin no válida (${JSON.stringify(it?.end)}).`);
    if (isValidDate(it?.start) && isValidDate(it?.end) && dateToDay(it.end) < dateToDay(it.start))
      p.push(`${w}: la fecha de fin es anterior a la de inicio.`);
    return {
      id: it?.id,
      kind: it?.kind === 'milestone' ? 'milestone' : 'task',
      phaseId: phaseIds.has(it?.phaseId) ? it.phaseId : null,
      name: str(it?.name),
      start: it?.start,
      end: it?.end,
      status: ITEM_STATUSES.includes(it?.status) ? it.status : 'todo',
      progress: Math.min(100, Math.max(0, num(it?.progress, 0))),
      owner: str(it?.owner),
      notes: str(it?.notes),
      ...(isColor(it?.color) ? { color: it.color } : {}),
    };
  });
  const itemIds = new Set(items.map((x: any) => x.id));
  const dependencies = (Array.isArray(b.dependencies) ? b.dependencies : []).map((d: any, i: number) => {
    const w = `${where}.dependencies[${i}]`;
    checkId(d?.id, w);
    if (!itemIds.has(d?.from)) p.push(`${w}: "from" apunta a un elemento inexistente (${JSON.stringify(d?.from)}).`);
    if (!itemIds.has(d?.to)) p.push(`${w}: "to" apunta a un elemento inexistente (${JSON.stringify(d?.to)}).`);
    return { id: d?.id, from: d?.from, to: d?.to, type: 'finish_to_start' as const };
  });
  return { id: b.id, type: 'roadmap', name: str(b.name, 'Hoja de ruta'), revision, phases, items, dependencies };
}
