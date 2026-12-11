// Panel lateral: propiedades del elemento seleccionado.
import React from 'react';
import { MapEdge, MapNode, NODE_SHAPES, NodeMapBoard, PALETTE } from '../../model/types';
import { MapOp } from '../../model/ops';
import { applyOps, renameBoard, useStore } from '../store';

const SHAPE_LABELS: Record<string, string> = { rect: 'Rectángulo', rounded: 'Redondeado', ellipse: 'Elipse', diamond: 'Rombo' };

export function PropertiesPanel({ board }: { board: NodeMapBoard }) {
  const selection = useStore((s) => s.selection);
  const nodes = board.nodes.filter((n) => selection.includes(n.id));
  const edges = board.edges.filter((e) => selection.includes(e.id));

  let body: React.ReactNode;
  if (nodes.length === 1 && edges.length === 0) body = <NodeProps board={board} node={nodes[0]} />;
  else if (edges.length === 1 && nodes.length === 0) body = <EdgeProps board={board} edge={edges[0]} />;
  else if (nodes.length + edges.length > 1) body = <MultiProps board={board} nodes={nodes} edges={edges} />;
  else body = <BoardProps board={board} />;

  return (
    <aside className="props" data-testid="properties-panel">
      {body}
    </aside>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

function Swatches({ value, onPick }: { value?: string; onPick: (c: string) => void }) {
  return (
    <div className="swatches">
      {PALETTE.map((c) => (
        <button key={c} type="button" className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} title={c} onClick={() => onPick(c)} />
      ))}
      <input type="color" className="swatch-custom" value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#e8c547'} onChange={(e) => onPick(e.target.value)} title="Color personalizado" />
    </div>
  );
}

function NodeProps({ board, node }: { board: NodeMapBoard; node: MapNode }) {
  const upd = (fields: Partial<MapNode>, label: string, key?: string) =>
    applyOps(board.id, [{ op: 'update_node', id: node.id, ...fields } as MapOp], label, { coalesceKey: key ? `${node.id}:${key}` : undefined });
  const num = (v: string, min: number) => Math.max(min, Math.round(Number(v) || 0));
  const incoming = board.edges.filter((e) => e.to === node.id).length;
  const outgoing = board.edges.filter((e) => e.from === node.id).length;
  return (
    <>
      <h3 className="props-title">Nodo</h3>
      <Field label="Título">
        <input data-testid="prop-label" value={node.label} onChange={(e) => upd({ label: e.target.value }, 'Editar título', 'label')} />
      </Field>
      <Field label="Descripción">
        <textarea rows={4} value={node.text} onChange={(e) => upd({ text: e.target.value }, 'Editar descripción', 'text')} />
      </Field>
      <Field label="Color">
        <Swatches value={node.color} onPick={(c) => upd({ color: c }, 'Cambiar color')} />
      </Field>
      <Field label="Forma">
        <select value={node.shape} onChange={(e) => upd({ shape: e.target.value as MapNode['shape'] }, 'Cambiar forma')}>
          {NODE_SHAPES.map((s) => (
            <option key={s} value={s}>{SHAPE_LABELS[s]}</option>
          ))}
        </select>
      </Field>
      <div className="field-row">
        <Field label="X"><input type="number" value={node.x} onChange={(e) => upd({ x: num(e.target.value, -1e6) }, 'Mover nodo', 'x')} /></Field>
        <Field label="Y"><input type="number" value={node.y} onChange={(e) => upd({ y: num(e.target.value, -1e6) }, 'Mover nodo', 'y')} /></Field>
      </div>
      <div className="field-row">
        <Field label="Ancho"><input type="number" min={40} max={2000} value={node.width} onChange={(e) => upd({ width: Math.min(2000, num(e.target.value, 40)) }, 'Cambiar tamaño', 'w')} /></Field>
        <Field label="Alto"><input type="number" min={30} max={2000} value={node.height} onChange={(e) => upd({ height: Math.min(2000, num(e.target.value, 30)) }, 'Cambiar tamaño', 'h')} /></Field>
      </div>
      <p className="props-meta">
        {incoming} entrantes · {outgoing} salientes
        <br />
        <span className="mono">{node.id}</span>
      </p>
    </>
  );
}

function EdgeProps({ board, edge }: { board: NodeMapBoard; edge: MapEdge }) {
  const upd = (fields: Partial<MapEdge>, label: string, key?: string) =>
    applyOps(board.id, [{ op: 'update_edge', id: edge.id, ...fields } as MapOp], label, { coalesceKey: key ? `${edge.id}:${key}` : undefined });
  const name = (id: string) => board.nodes.find((n) => n.id === id)?.label || id;
  return (
    <>
      <h3 className="props-title">Conexión</h3>
      <p className="props-meta">
        {name(edge.from)} → {name(edge.to)}
      </p>
      <Field label="Etiqueta">
        <input data-testid="prop-edge-label" value={edge.label} onChange={(e) => upd({ label: e.target.value }, 'Editar etiqueta', 'label')} />
      </Field>
      <Field label="Línea">
        <select value={edge.style} onChange={(e) => upd({ style: e.target.value as MapEdge['style'] }, 'Cambiar línea')}>
          <option value="solid">Continua</option>
          <option value="dashed">Discontinua</option>
        </select>
      </Field>
      <Field label="Flechas">
        <select value={edge.arrow} onChange={(e) => upd({ arrow: e.target.value as MapEdge['arrow'] }, 'Cambiar flechas')}>
          <option value="end">Al final</option>
          <option value="both">En ambos extremos</option>
          <option value="none">Sin flecha</option>
        </select>
      </Field>
      <button className="btn wide" onClick={() => upd({ from: edge.to, to: edge.from }, 'Invertir conexión')}>
        Invertir sentido
      </button>
      <p className="props-meta mono">{edge.id}</p>
    </>
  );
}

function MultiProps({ board, nodes, edges }: { board: NodeMapBoard; nodes: MapNode[]; edges: MapEdge[] }) {
  return (
    <>
      <h3 className="props-title">Selección múltiple</h3>
      <p className="props-meta">
        {nodes.length} nodos · {edges.length} conexiones
      </p>
      {nodes.length > 0 && (
        <Field label="Color de los nodos">
          <Swatches onPick={(c) => applyOps(board.id, nodes.map((n) => ({ op: 'update_node', id: n.id, color: c }) as MapOp), 'Cambiar color')} />
        </Field>
      )}
      {edges.length > 0 && (
        <Field label="Línea de las conexiones">
          <select
            value=""
            onChange={(e) => e.target.value && applyOps(board.id, edges.map((x) => ({ op: 'update_edge', id: x.id, style: e.target.value }) as MapOp), 'Cambiar línea')}
          >
            <option value="">—</option>
            <option value="solid">Continua</option>
            <option value="dashed">Discontinua</option>
          </select>
        </Field>
      )}
      <p className="props-hint">Arrastra cualquiera de los nodos seleccionados para moverlos juntos. Ctrl+D duplica la selección.</p>
    </>
  );
}

function BoardProps({ board }: { board: NodeMapBoard }) {
  return (
    <>
      <h3 className="props-title">Tablero</h3>
      <Field label="Nombre">
        <input key={board.id + board.name} defaultValue={board.name} onBlur={(e) => renameBoard(board.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </Field>
      <p className="props-meta">
        {board.nodes.length} nodos · {board.edges.length} conexiones
      </p>
      <div className="help">
        <div className="help-title">Atajos</div>
        <dl>
          <dt>Doble clic</dt><dd>Nuevo nodo / editar título</dd>
          <dt>Arrastrar ●</dt><dd>Conectar con otro nodo</dd>
          <dt>Arrastrar vacío</dt><dd>Seleccionar por área</dd>
          <dt>Ctrl / Mayús + clic</dt><dd>Añadir a la selección</dd>
          <dt>Espacio + arrastrar</dt><dd>Desplazar el lienzo</dd>
          <dt>Rueda / Ctrl + rueda</dt><dd>Desplazar / zoom</dd>
          <dt>Ctrl+Z · Ctrl+Y</dt><dd>Deshacer · rehacer</dd>
          <dt>Ctrl+D · Supr</dt><dd>Duplicar · eliminar</dd>
        </dl>
      </div>
    </>
  );
}
