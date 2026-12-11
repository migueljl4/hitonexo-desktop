// Tipos del modelo de HitoNexo. Ver docs/FORMATO.md para la especificación del archivo.

export const FORMAT_NAME = 'hitonexo';
export const SCHEMA_VERSION = 1;

/** Fecha de calendario en formato YYYY-MM-DD. */
export type ISODate = string;

export type ItemStatus = 'todo' | 'in_progress' | 'done' | 'blocked';
export const ITEM_STATUSES: ItemStatus[] = ['todo', 'in_progress', 'done', 'blocked'];

export interface Phase {
  id: string;
  name: string;
  color: string;
  collapsed?: boolean;
}

export interface RoadmapItem {
  id: string;
  kind: 'task' | 'milestone';
  phaseId: string | null;
  name: string;
  start: ISODate;
  end: ISODate;
  status: ItemStatus;
  progress: number; // 0..100
  owner: string;
  notes: string;
  color?: string;
}

export interface Dependency {
  id: string;
  /** Elemento predecesor (debe terminar antes). */
  from: string;
  /** Elemento sucesor. */
  to: string;
  type: 'finish_to_start';
}

export interface RoadmapBoard {
  id: string;
  type: 'roadmap';
  name: string;
  revision: number;
  phases: Phase[];
  items: RoadmapItem[];
  dependencies: Dependency[];
}

export type NodeShape = 'rect' | 'rounded' | 'ellipse' | 'diamond';
export const NODE_SHAPES: NodeShape[] = ['rect', 'rounded', 'ellipse', 'diamond'];

export interface MapNode {
  id: string;
  label: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  shape: NodeShape;
  groupId: string | null;
}

export interface MapGroup {
  id: string;
  label: string;
  color: string;
}

export type EdgeStyle = 'solid' | 'dashed';
export type EdgeArrow = 'end' | 'both' | 'none';

export interface MapEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  style: EdgeStyle;
  arrow: EdgeArrow;
}

export interface NodeMapBoard {
  id: string;
  type: 'nodemap';
  name: string;
  revision: number;
  nodes: MapNode[];
  groups: MapGroup[];
  edges: MapEdge[];
}

export type Board = RoadmapBoard | NodeMapBoard;
export type BoardType = Board['type'];

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDoc {
  format: typeof FORMAT_NAME;
  schemaVersion: number;
  app?: { name: string; version: string };
  project: ProjectMeta;
  boards: Board[];
}

export const PALETTE = ['#e8c547', '#5ec8d8', '#8fd16a', '#e98a5b', '#b58cf0', '#f06d8c', '#9aa5b1'];
