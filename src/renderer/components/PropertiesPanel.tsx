// Panel lateral: propiedades del elemento seleccionado (mapas de nodos y hojas de ruta).
import React from 'react';
import {
  Board, ITEM_STATUSES, MapEdge, MapGroup, MapNode, NODE_SHAPES, NodeMapBoard, PALETTE, Phase, RoadmapBoard, RoadmapItem,
} from '../../model/types';
import { BoardOp } from '../../model/ops';
import { addDays, dateToDay } from '../../model/util';
import { applyOps, renameBoard, toast, useStore } from '../store';
import { STATUS_LABEL } from '../roadmap/RoadmapSvg';

const SHAPE_LABELS: Record<string, string> = { rect: 'Rectángulo', rounded: 'Redondeado', ellipse: 'Elipse', diamond: 'Rombo' };

export function PropertiesPanel({ board }: { board: Board }) {
  const selection = useStore((s) => s.selection);
  return (
    <aside className="props" data-testid="properties-panel">
      {board.type === 'nodemap' ? <MapPanel board={board} selection={selection} /> : <RoadmapPanel board={board} selection={selection} />}
    </aside>
  );
}

function apply(board: Board, op: BoardOp | BoardOp[], label: string, key?: string) {
  const res = applyOps(board.id, Array.isArray(op) ? op : [op], label, { coalesceKey: key });
  if (!res.ok) toast(res.errors[0].message, 'error');
  return res;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

function Swatches({ value, onPick, extra }: { value?: string; onPick: (c: string) => void; extra?: React.ReactNode }) {
  return (
    <div className="swatches">
      {PALETTE.map((c) => (
        <button key={c} type="button" className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} title={c} onClick={() => onPick(c)} />
      ))}
      <input type="color" className="swatch-custom" value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#e8c547'} onChange={(e) => onPick(e.target.value)} title="Color personalizado" />
      {extra}
    </div>
  );
}

// --- Mapa de nodos -----------------------------------------------------------------------

function MapPanel({ board, selection }: { board: NodeMapBoard; selection: string[] }) {
  const nodes = board.nodes.filter((n) => selection.includes(n.id));
  const edges = board.edges.filter((e) => selection.includes(e.id));
  const groups = board.groups.filter((g) => selection.includes(g.id));
  const total = nodes.length + edges.length + groups.length;
  if (total === 1 && nodes.length) return <NodeProps board={board} node={nodes[0]} />;
  if (total === 1 && edges.length) return <EdgeProps board={board} edge={edges[0]} />;
  if (total === 1 && groups.length) return <GroupProps board={board} group={groups[0]} />;
  if (total > 1) return <MapMultiProps board={board} nodes={nodes} edges={edges} groups={groups} />;
  return <MapBoardProps board={board} />;
}

function NodeProps({ board, node }: { board: NodeMapBoard; node: MapNode }) {
  const upd = (fields: Partial<MapNode>, label: string, key?: string) => apply(board, { op: 'update_node', id: node.id, ...fields } as BoardOp, label, key && `${node.id}:${key}`);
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
      <div className="field-row">
        <Field label="Forma">
          <select value={node.shape} onChange={(e) => upd({ shape: e.target.value as MapNode['shape'] }, 'Cambiar forma')}>
            {NODE_SHAPES.map((s) => (
              <option key={s} value={s}>{SHAPE_LABELS[s]}</option>
            ))}
          </select>
        </Field>
        <Field label="Grupo">
          <select value={node.groupId ?? ''} onChange={(e) => apply(board, { op: 'set_group', nodeIds: [node.id], groupId: e.target.value || null }, 'Cambiar grupo')}>
            <option value="">Ninguno</option>
            {board.groups.map((g) => (
              <option key={g.id} value={g.id}>{g.label || g.id}</option>
            ))}
          </select>
        </Field>
      </div>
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
  const upd = (fields: Partial<MapEdge>, label: string, key?: string) => apply(board, { op: 'update_edge', id: edge.id, ...fields } as BoardOp, label, key && `${edge.id}:${key}`);
  const name = (id: string) => board.nodes.find((n) => n.id === id)?.label || id;
  return (
    <>
      <h3 className="props-title">Conexión</h3>
      <p className="props-meta">{name(edge.from)} → {name(edge.to)}</p>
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
      <button className="btn wide" onClick={() => upd({ from: edge.to, to: edge.from }, 'Invertir conexión')}>Invertir sentido</button>
      <p className="props-meta mono">{edge.id}</p>
    </>
  );
}

function GroupProps({ board, group }: { board: NodeMapBoard; group: MapGroup }) {
  const members = board.nodes.filter((n) => n.groupId === group.id);
  return (
    <>
      <h3 className="props-title">Grupo</h3>
      <Field label="Título">
        <input data-testid="prop-group-label" value={group.label} onChange={(e) => apply(board, { op: 'update_group', id: group.id, label: e.target.value }, 'Editar grupo', `${group.id}:label`)} />
      </Field>
      <Field label="Color">
        <Swatches value={group.color} onPick={(c) => apply(board, { op: 'update_group', id: group.id, color: c }, 'Cambiar color del grupo')} />
      </Field>
      <p className="props-meta">{members.length} nodos: {members.map((m) => m.label).join(', ')}</p>
      <button className="btn wide" onClick={() => apply(board, { op: 'auto_layout', nodeIds: members.map((m) => m.id) }, 'Distribuir grupo')}>Distribuir este grupo</button>
      <button className="btn wide" onClick={() => apply(board, { op: 'delete_group', id: group.id }, 'Desagrupar')}>Desagrupar (Ctrl+Mayús+G)</button>
      <p className="props-meta mono">{group.id}</p>
    </>
  );
}

function MapMultiProps({ board, nodes, edges, groups }: { board: NodeMapBoard; nodes: MapNode[]; edges: MapEdge[]; groups: MapGroup[] }) {
  return (
    <>
      <h3 className="props-title">Selección múltiple</h3>
      <p className="props-meta">{nodes.length} nodos · {edges.length} conexiones · {groups.length} grupos</p>
      {nodes.length > 0 && (
        <Field label="Color de los nodos">
          <Swatches onPick={(c) => apply(board, nodes.map((n) => ({ op: 'update_node', id: n.id, color: c }) as BoardOp), 'Cambiar color')} />
        </Field>
      )}
      {edges.length > 0 && (
        <Field label="Línea de las conexiones">
          <select value="" onChange={(e) => e.target.value && apply(board, edges.map((x) => ({ op: 'update_edge', id: x.id, style: e.target.value }) as BoardOp), 'Cambiar línea')}>
            <option value="">—</option>
            <option value="solid">Continua</option>
            <option value="dashed">Discontinua</option>
          </select>
        </Field>
      )}
      {nodes.length > 0 && (
        <>
          <button className="btn wide" onClick={() => apply(board, { op: 'add_group', label: 'Grupo', nodeIds: nodes.map((n) => n.id) }, 'Agrupar')}>Agrupar (Ctrl+G)</button>
          <button className="btn wide" onClick={() => apply(board, { op: 'auto_layout', nodeIds: nodes.map((n) => n.id) }, 'Distribuir selección')}>Distribuir la selección</button>
        </>
      )}
      <p className="props-hint">Arrastra cualquiera de los nodos seleccionados para moverlos juntos. Ctrl+D duplica la selección.</p>
    </>
  );
}

function BoardName({ board }: { board: Board }) {
  return (
    <Field label="Nombre">
      <input key={board.id + board.name} defaultValue={board.name} onBlur={(e) => renameBoard(board.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    </Field>
  );
}

function Help({ rows }: { rows: [string, string][] }) {
  return (
    <div className="help">
      <div className="help-title">Atajos</div>
      <dl>
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
}

function MapBoardProps({ board }: { board: NodeMapBoard }) {
  return (
    <>
      <h3 className="props-title">Mapa de nodos</h3>
      <BoardName board={board} />
      <p className="props-meta">{board.nodes.length} nodos · {board.edges.length} conexiones · {board.groups.length} grupos</p>
      <Help
        rows={[
          ['Doble clic', 'Nuevo nodo / editar título'],
          ['Arrastrar ●', 'Conectar con otro nodo'],
          ['Arrastrar vacío', 'Seleccionar por área'],
          ['Ctrl / Mayús + clic', 'Añadir a la selección'],
          ['Espacio + arrastrar', 'Desplazar el lienzo'],
          ['Rueda / Ctrl + rueda', 'Desplazar / zoom'],
          ['Ctrl+G · Ctrl+Mayús+G', 'Agrupar · desagrupar'],
          ['Ctrl+L', 'Distribución automática'],
          ['Ctrl+F', 'Buscar'],
          ['Ctrl+Z · Ctrl+Y', 'Deshacer · rehacer'],
          ['Ctrl+D · Supr', 'Duplicar · eliminar'],
        ]}
      />
    </>
  );
}

// --- Hoja de ruta ------------------------------------------------------------------------

function RoadmapPanel({ board, selection }: { board: RoadmapBoard; selection: string[] }) {
  const items = board.items.filter((i) => selection.includes(i.id));
  const phases = board.phases.filter((p) => selection.includes(p.id));
  const deps = board.dependencies.filter((d) => selection.includes(d.id));
  const total = items.length + phases.length + deps.length;
  if (total === 1 && items.length) return <ItemProps board={board} item={items[0]} />;
  if (total === 1 && phases.length) return <PhaseProps board={board} phase={phases[0]} />;
  if (total === 1 && deps.length) {
    const d = deps[0];
    const name = (id: string) => board.items.find((i) => i.id === id)?.name ?? id;
    return (
      <>
        <h3 className="props-title">Dependencia</h3>
        <p className="props-meta">«{name(d.from)}» debe terminar antes de que empiece «{name(d.to)}».</p>
        <button className="btn wide" onClick={() => apply(board, { op: 'delete_dependency', id: d.id }, 'Eliminar dependencia')}>Eliminar dependencia</button>
        <p className="props-meta mono">{d.id}</p>
      </>
    );
  }
  if (total > 1) return <RoadmapMultiProps board={board} items={items} />;
  return (
    <>
      <h3 className="props-title">Hoja de ruta</h3>
      <BoardName board={board} />
      <p className="props-meta">
        {board.phases.length} fases · {board.items.filter((i) => i.kind === 'task').length} tareas · {board.items.filter((i) => i.kind === 'milestone').length} hitos ·{' '}
        {board.dependencies.length} dependencias
      </p>
      <Help
        rows={[
          ['Arrastrar barra', 'Mover fechas'],
          ['Arrastrar extremos', 'Cambiar inicio / fin'],
          ['Arrastrar ●', 'Crear dependencia'],
          ['Doble clic', 'Nueva tarea en esa fecha'],
          ['← →', 'Mover 1 día (Mayús: 1 semana)'],
          ['Ctrl + rueda', 'Zoom temporal'],
          ['Ctrl+F', 'Buscar'],
          ['Ctrl+Z · Ctrl+Y', 'Deshacer · rehacer'],
          ['Ctrl+D · Supr', 'Duplicar · eliminar'],
        ]}
      />
      <p className="props-hint">Las dependencias en rojo discontinuo indican que la tarea empieza antes de que termine su predecesora.</p>
    </>
  );
}

function ItemProps({ board, item }: { board: RoadmapBoard; item: RoadmapItem }) {
  const upd = (fields: Record<string, unknown>, label: string, key?: string) => apply(board, { op: 'update_item', id: item.id, ...fields } as BoardOp, label, key && `${item.id}:${key}`);
  const preds = board.dependencies.filter((d) => d.to === item.id);
  const succs = board.dependencies.filter((d) => d.from === item.id);
  const name = (id: string) => board.items.find((i) => i.id === id)?.name ?? id;
  const candidates = board.items.filter((i) => i.id !== item.id && !preds.some((d) => d.from === i.id));
  const ms = item.kind === 'milestone';
  return (
    <>
      <h3 className="props-title">{ms ? 'Hito' : 'Tarea'}</h3>
      <Field label="Nombre">
        <input data-testid="prop-item-name" value={item.name} onChange={(e) => e.target.value.trim() && upd({ name: e.target.value }, 'Editar nombre', 'name')} />
      </Field>
      <Field label="Fase">
        <select value={item.phaseId ?? ''} onChange={(e) => apply(board, { op: 'move_item', id: item.id, phaseId: e.target.value || null }, 'Cambiar de fase')}>
          <option value="">Sin fase</option>
          {board.phases.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </Field>
      {ms ? (
        <Field label="Fecha">
          <input type="date" data-testid="prop-date" value={item.start} onChange={(e) => e.target.value && upd({ date: e.target.value }, 'Cambiar fecha')} />
        </Field>
      ) : (
        <div className="field-row">
          <Field label="Inicio">
            <input
              type="date"
              data-testid="prop-start"
              value={item.start}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                // Si el nuevo inicio queda después del fin, se conserva la duración desplazando el fin.
                const dur = dateToDay(item.end) - dateToDay(item.start);
                upd(dateToDay(v) > dateToDay(item.end) ? { start: v, end: addDays(v, dur) } : { start: v }, 'Cambiar fecha de inicio');
              }}
            />
          </Field>
          <Field label="Fin">
            <input type="date" data-testid="prop-end" value={item.end} min={item.start} onChange={(e) => e.target.value && upd({ end: e.target.value }, 'Cambiar fecha de fin')} />
          </Field>
        </div>
      )}
      {!ms && <p className="props-meta">{dateToDay(item.end) - dateToDay(item.start) + 1} días</p>}
      <div className="field-row">
        <Field label="Estado">
          <select data-testid="prop-status" value={item.status} onChange={(e) => upd({ status: e.target.value }, 'Cambiar estado')}>
            {ITEM_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </Field>
        {!ms && (
          <Field label={`Progreso ${item.progress}%`}>
            <input type="range" min={0} max={100} step={5} value={item.progress} onChange={(e) => upd({ progress: Number(e.target.value) }, 'Cambiar progreso', 'progress')} />
          </Field>
        )}
      </div>
      <Field label="Responsable">
        <input value={item.owner} onChange={(e) => upd({ owner: e.target.value }, 'Editar responsable', 'owner')} />
      </Field>
      <Field label="Notas">
        <textarea rows={3} value={item.notes} onChange={(e) => upd({ notes: e.target.value }, 'Editar notas', 'notes')} />
      </Field>
      <Field label="Color">
        <Swatches
          value={item.color}
          onPick={(c) => upd({ color: c }, 'Cambiar color')}
          extra={item.color && <button className="btn small" type="button" onClick={() => upd({ color: null }, 'Usar color de la fase')}>De la fase</button>}
        />
      </Field>
      <div className="field">
        <span className="field-label">Depende de</span>
        {preds.map((d) => (
          <div key={d.id} className="dep-row">
            <span>{name(d.from)}</span>
            <button className="tab-close" title="Quitar dependencia" onClick={() => apply(board, { op: 'delete_dependency', id: d.id }, 'Eliminar dependencia')}>×</button>
          </div>
        ))}
        <select data-testid="prop-add-dep" value="" onChange={(e) => e.target.value && apply(board, { op: 'add_dependency', from: e.target.value, to: item.id }, 'Añadir dependencia')}>
          <option value="">+ Añadir predecesora…</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      {succs.length > 0 && <p className="props-meta">Bloquea a: {succs.map((d) => name(d.to)).join(', ')}</p>}
      <p className="props-meta mono">{item.id}</p>
    </>
  );
}

function PhaseProps({ board, phase }: { board: RoadmapBoard; phase: Phase }) {
  const idx = board.phases.indexOf(phase);
  return (
    <>
      <h3 className="props-title">Fase</h3>
      <Field label="Nombre">
        <input data-testid="prop-phase-name" value={phase.name} onChange={(e) => e.target.value.trim() && apply(board, { op: 'update_phase', id: phase.id, name: e.target.value }, 'Renombrar fase', `${phase.id}:name`)} />
      </Field>
      <Field label="Color">
        <Swatches value={phase.color} onPick={(c) => apply(board, { op: 'update_phase', id: phase.id, color: c }, 'Cambiar color de la fase')} />
      </Field>
      <div className="field-row">
        <button className="btn" disabled={idx === 0} onClick={() => apply(board, { op: 'move_phase', id: phase.id, index: idx - 1 }, 'Subir fase')}>↑ Subir</button>
        <button className="btn" disabled={idx === board.phases.length - 1} onClick={() => apply(board, { op: 'move_phase', id: phase.id, index: idx + 1 }, 'Bajar fase')}>↓ Bajar</button>
        <button className="btn" onClick={() => apply(board, { op: 'update_phase', id: phase.id, collapsed: !phase.collapsed }, phase.collapsed ? 'Desplegar fase' : 'Plegar fase')}>{phase.collapsed ? 'Desplegar' : 'Plegar'}</button>
      </div>
      <p className="props-meta">{board.items.filter((i) => i.phaseId === phase.id).length} elementos. Al eliminar la fase, sus tareas pasan a «Sin fase».</p>
      <p className="props-meta mono">{phase.id}</p>
    </>
  );
}

function RoadmapMultiProps({ board, items }: { board: RoadmapBoard; items: RoadmapItem[] }) {
  return (
    <>
      <h3 className="props-title">Selección múltiple</h3>
      <p className="props-meta">{items.length} elementos seleccionados</p>
      {items.length > 0 && (
        <>
          <Field label="Estado">
            <select value="" onChange={(e) => e.target.value && apply(board, items.map((i) => ({ op: 'update_item', id: i.id, status: e.target.value }) as BoardOp), 'Cambiar estado')}>
              <option value="">—</option>
              {ITEM_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </Field>
          <Field label="Mover a la fase">
            <select value="" onChange={(e) => e.target.value && apply(board, items.map((i) => ({ op: 'move_item', id: i.id, phaseId: e.target.value === '-' ? null : e.target.value }) as BoardOp), 'Cambiar de fase')}>
              <option value="">—</option>
              {board.phases.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
              <option value="-">Sin fase</option>
            </select>
          </Field>
        </>
      )}
      <p className="props-hint">Arrastra cualquiera de las barras seleccionadas para mover todas las fechas a la vez.</p>
    </>
  );
}
