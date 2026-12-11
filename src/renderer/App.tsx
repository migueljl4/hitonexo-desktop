import React, { useEffect, useRef, useState } from 'react';
import logoUrl from '../../build/icon-src/hitonexo.svg';
import { Board } from '../model/types';
import { BoardOp, duplicateOps } from '../model/ops';
import { LayoutDirection } from '../model/layout';
import { addDays } from '../model/util';
import {
  activeBoard, addNodeMapBoard, addRoadmapBoard, applyOps, closeSearch, deleteBoard, isDirty, openSearch, redo, renameBoard,
  setActiveBoard, setDialog, setSearchQuery, setSelection, stepSearch, store, toast, undo, useStore,
} from './store';
import { bridge, closeProject, fileName, newFile, openFile, openPath, openSample, requestClose, save, saveAs } from './files';
import { DropOverlay, StartScreen } from './components/StartScreen';
import { exportActive, importJson } from './export/importExport';
import { NodeMapView, mapViewCommands } from './components/NodeMapView';
import { RoadmapView, roadmapViewCommands } from './roadmap/RoadmapView';
import { PropertiesPanel } from './components/PropertiesPanel';
import { AiSettingsDialog, ApiPill } from './components/AiSettings';

let layoutDirection: LayoutDirection = 'LR';

function current(): Board | undefined {
  return activeBoard(store.get());
}

function run(board: Board, ops: BoardOp[], label: string, opts: { select?: 'created' } = {}) {
  if (!ops.length) return;
  const res = applyOps(board.id, ops, label, opts);
  if (!res.ok) toast(res.errors.map((e) => e.message).join('\n'), 'error');
  return res;
}

function deleteSelection() {
  const s = store.get();
  const b = current();
  if (!b || !s.selection.length) return;
  const sel = new Set(s.selection);
  if (b.type === 'nodemap') {
    const nodes = b.nodes.filter((n) => sel.has(n.id));
    const edges = b.edges.filter((e) => sel.has(e.id) && !sel.has(e.from) && !sel.has(e.to));
    const groups = b.groups.filter((g) => sel.has(g.id));
    const n = nodes.length + edges.length + groups.length;
    run(b, [
      ...edges.map((e) => ({ op: 'delete_edge' as const, id: e.id })),
      ...nodes.map((x) => ({ op: 'delete_node' as const, id: x.id })),
      ...groups.map((g) => ({ op: 'delete_group' as const, id: g.id })),
    ], n > 1 ? 'Eliminar selección' : nodes.length ? 'Eliminar nodo' : edges.length ? 'Eliminar conexión' : 'Eliminar grupo');
  } else {
    const items = b.items.filter((i) => sel.has(i.id));
    const deps = b.dependencies.filter((d) => sel.has(d.id) && !sel.has(d.from) && !sel.has(d.to));
    const phases = b.phases.filter((p) => sel.has(p.id));
    const n = items.length + deps.length + phases.length;
    run(b, [
      ...deps.map((d) => ({ op: 'delete_dependency' as const, id: d.id })),
      ...items.map((i) => ({ op: 'delete_item' as const, id: i.id })),
      ...phases.map((p) => ({ op: 'delete_phase' as const, id: p.id })),
    ], n > 1 ? 'Eliminar selección' : items.length ? 'Eliminar elemento' : deps.length ? 'Eliminar dependencia' : 'Eliminar fase');
  }
  setSelection([]);
}

function duplicateSelection() {
  const s = store.get();
  const b = current();
  if (!b) return;
  const ids = s.selection.filter((id) => (b.type === 'nodemap' ? b.nodes.some((n) => n.id === id) : b.items.some((i) => i.id === id)));
  if (!ids.length) return;
  const { ops } = duplicateOps(b, ids);
  run(b, ops, ids.length > 1 ? 'Duplicar selección' : 'Duplicar', { select: 'created' });
}

function selectAll() {
  const b = current();
  if (!b) return;
  setSelection(b.type === 'nodemap' ? [...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id)] : b.items.map((i) => i.id));
}

function nudge(dx: number, dy: number, big: boolean) {
  const s = store.get();
  const b = current();
  if (!b) return;
  if (b.type === 'nodemap') {
    const step = big ? 40 : 8;
    const nodes = b.nodes.filter((n) => s.selection.includes(n.id));
    if (nodes.length) applyOps(b.id, nodes.map((n) => ({ op: 'update_node' as const, id: n.id, x: n.x + dx * step, y: n.y + dy * step })), 'Mover nodos', { coalesceKey: 'nudge' });
  } else if (dx) {
    const days = dx * (big ? 7 : 1);
    const items = b.items.filter((i) => s.selection.includes(i.id));
    if (items.length)
      applyOps(b.id, items.map((i) => (i.kind === 'milestone' ? { op: 'update_item' as const, id: i.id, date: addDays(i.start, days) } : { op: 'update_item' as const, id: i.id, start: addDays(i.start, days), end: addDays(i.end, days) })), 'Mover fechas', { coalesceKey: 'nudge' });
  }
}

function groupSelection() {
  const s = store.get();
  const b = current();
  if (!b || b.type !== 'nodemap') return;
  const nodes = b.nodes.filter((n) => s.selection.includes(n.id));
  if (!nodes.length) return toast('Selecciona uno o más nodos para agruparlos.');
  const res = run(b, [{ op: 'add_group', label: 'Grupo', nodeIds: nodes.map((n) => n.id) }], 'Agrupar');
  if (res?.ok) setSelection(res.created);
}

function ungroupSelection() {
  const s = store.get();
  const b = current();
  if (!b || b.type !== 'nodemap') return;
  const ids = new Set<string>();
  for (const id of s.selection) {
    if (b.groups.some((g) => g.id === id)) ids.add(id);
    const n = b.nodes.find((x) => x.id === id);
    if (n?.groupId) ids.add(n.groupId);
  }
  run(b, [...ids].map((id) => ({ op: 'delete_group' as const, id })), 'Desagrupar');
}

function autoLayout(direction = layoutDirection) {
  const b = current();
  if (!b || b.type !== 'nodemap' || !b.nodes.length) return;
  layoutDirection = direction;
  run(b, [{ op: 'auto_layout', direction }], 'Distribución automática');
  requestAnimationFrame(() => mapViewCommands.fit());
}

function addRoadmapItem(kind: 'task' | 'milestone' | 'phase') {
  const b = current();
  if (!b || b.type !== 'roadmap') return;
  const { date, phaseId } = roadmapViewCommands.insertionPoint();
  if (kind === 'phase') return run(b, [{ op: 'add_phase', name: `Fase ${b.phases.length + 1}` }], 'Añadir fase', { select: 'created' });
  if (kind === 'milestone') return run(b, [{ op: 'add_milestone', name: 'Nuevo hito', date, phaseId }], 'Añadir hito', { select: 'created' });
  return run(b, [{ op: 'add_task', name: 'Nueva tarea', start: date, end: addDays(date, 6), phaseId }], 'Añadir tarea', { select: 'created' });
}

/** Órdenes que también funcionan sin proyecto abierto (pantalla de inicio). */
const START_COMMANDS = new Set(['new', 'open', 'open-path', 'open-sample', 'ai-settings', 'close-requested']);

export function runCommand(cmd: string, arg?: string) {
  if (store.get().screen !== 'editor' && !START_COMMANDS.has(cmd)) return;
  const isMap = current()?.type === 'nodemap';
  switch (cmd) {
    case 'new': return void newFile();
    case 'open': return void openFile();
    case 'open-path': return arg ? void openPath(arg) : undefined;
    case 'save': return void save();
    case 'save-as': return void saveAs();
    case 'close-project': return void closeProject();
    case 'undo': return undo();
    case 'redo': return redo();
    case 'delete': return deleteSelection();
    case 'duplicate': return duplicateSelection();
    case 'select-all': return selectAll();
    case 'find': return openSearch();
    case 'add-node': return isMap ? mapViewCommands.addNodeAtCenter() : void addRoadmapItem('task');
    case 'add-task': return void addRoadmapItem('task');
    case 'add-milestone': return void addRoadmapItem('milestone');
    case 'add-phase': return void addRoadmapItem('phase');
    case 'add-map': return addNodeMapBoard();
    case 'add-roadmap': return addRoadmapBoard();
    case 'group': return groupSelection();
    case 'ungroup': return ungroupSelection();
    case 'layout': return autoLayout((arg as LayoutDirection) || layoutDirection);
    case 'today': return roadmapViewCommands.today();
    case 'zoom-in': return isMap ? mapViewCommands.zoomBy(1.2) : roadmapViewCommands.zoomBy(1.25);
    case 'zoom-out': return isMap ? mapViewCommands.zoomBy(1 / 1.2) : roadmapViewCommands.zoomBy(1 / 1.25);
    case 'zoom-fit': return isMap ? mapViewCommands.fit() : roadmapViewCommands.fit();
    case 'ai-settings': return setDialog('ai');
    case 'import-json': return void importJson();
    case 'export-png': return void exportActive('png');
    case 'export-pdf': return void exportActive('pdf');
    case 'export-svg': return void exportActive('svg');
    case 'export-json-board': return void exportActive('json-board');
    case 'export-json-project': return void exportActive('json-project');
    case 'open-sample': return void openSample();
    case 'close-requested': return void requestClose();
  }
}

function isField(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

function onKeyDown(e: KeyboardEvent) {
  if (store.get().confirm) return;
  if (store.get().dialog) {
    if (e.key === 'Escape') setDialog(null);
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (store.get().screen !== 'editor') {
    // En la pantalla de inicio solo hay Nuevo y Abrir; el resto de teclas son de la propia pantalla.
    if (mod && k === 'n') { e.preventDefault(); return runCommand('new'); }
    if (mod && k === 'o') { e.preventDefault(); return runCommand('open'); }
    return;
  }
  // Atajos que funcionan también con el foco en un campo de texto.
  if (mod && k === 's') { e.preventDefault(); return runCommand(e.shiftKey ? 'save-as' : 'save'); }
  if (mod && k === 'o') { e.preventDefault(); return runCommand('open'); }
  if (mod && k === 'n') { e.preventDefault(); return runCommand('new'); }
  if (mod && k === 'f') { e.preventDefault(); return runCommand('find'); }
  if (mod && k === 'e') { e.preventDefault(); return runCommand('export-png'); }
  if (mod && k === 'p') { e.preventDefault(); return runCommand('export-pdf'); }
  if (isField(e.target)) return; // En los campos, Ctrl+Z, Supr, etc. editan el texto.
  if (mod && k === 'z') { e.preventDefault(); return runCommand(e.shiftKey ? 'redo' : 'undo'); }
  if (mod && k === 'y') { e.preventDefault(); return runCommand('redo'); }
  if (mod && k === 'd') { e.preventDefault(); return runCommand('duplicate'); }
  if (mod && k === 'a') { e.preventDefault(); return runCommand('select-all'); }
  if (mod && k === 'g') { e.preventDefault(); return runCommand(e.shiftKey ? 'ungroup' : 'group'); }
  if (mod && k === 'l') { e.preventDefault(); return runCommand('layout'); }
  if (mod && (k === '+' || k === '=')) { e.preventDefault(); return runCommand('zoom-in'); }
  if (mod && k === '-') { e.preventDefault(); return runCommand('zoom-out'); }
  if (mod && k === '0') { e.preventDefault(); return runCommand('zoom-fit'); }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); return runCommand('delete'); }
  if (k === 'n') { e.preventDefault(); return runCommand('add-node'); }
  if (k === 'escape') {
    if (store.get().search.open) return closeSearch();
    return setSelection([]);
  }
  if (k === 'arrowleft') { e.preventDefault(); return nudge(-1, 0, e.shiftKey); }
  if (k === 'arrowright') { e.preventDefault(); return nudge(1, 0, e.shiftKey); }
  if (k === 'arrowup') { e.preventDefault(); return nudge(0, -1, e.shiftKey); }
  if (k === 'arrowdown') { e.preventDefault(); return nudge(0, 1, e.shiftKey); }
}

export function App() {
  const screen = useStore((s) => s.screen);
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (screen === 'editor') return <Editor />;
  return (
    <div className="app-start">
      {screen === 'start' && <StartScreen />}
      <StartTitle />
      <Toasts />
      <AiSettingsDialog />
      <ConfirmDialog />
      <DropOverlay />
    </div>
  );
}

function StartTitle() {
  useEffect(() => {
    document.title = 'HitoNexo';
    bridge().setTitle('HitoNexo', false);
  }, []);
  return null;
}

function Editor() {
  const doc = useStore((s) => s.doc);
  const activeId = useStore((s) => s.activeBoardId);
  const filePath = useStore((s) => s.filePath);
  const dirty = useStore((s) => isDirty(s));
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const undoLabel = useStore((s) => s.past[s.past.length - 1]?.label);
  const redoLabel = useStore((s) => s.future[0]?.label);
  const hasSelection = useStore((s) => s.selection.length > 0);
  const board = doc.boards.find((b) => b.id === activeId);

  useEffect(() => {
    const title = `${dirty ? '• ' : ''}${fileName(filePath)} — HitoNexo`;
    document.title = title;
    bridge().setTitle(title, dirty);
  }, [dirty, filePath]);

  const isMap = board?.type === 'nodemap';

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">
          <img className="brand-mark" src={logoUrl} alt="" width={18} height={18} /> HitoNexo
        </div>
        <div className="tb-group">
          <button className="btn" onClick={() => runCommand('new')} title="Nuevo proyecto (Ctrl+N)">Nuevo</button>
          <button className="btn" onClick={() => runCommand('open')} title="Abrir (Ctrl+O)" data-testid="btn-open">Abrir</button>
          <button className="btn" onClick={() => runCommand('save')} title="Guardar (Ctrl+S)" data-testid="btn-save">Guardar</button>
          <button className="btn" onClick={() => runCommand('save-as')} title="Guardar como (Ctrl+Mayús+S)">Guardar como</button>
          <ExportButton />
        </div>
        <div className="tb-group">
          <button className="btn icon" disabled={!canUndo} onClick={() => runCommand('undo')} title={`Deshacer${undoLabel ? `: ${undoLabel}` : ''} (Ctrl+Z)`} data-testid="btn-undo">↶</button>
          <button className="btn icon" disabled={!canRedo} onClick={() => runCommand('redo')} title={`Rehacer${redoLabel ? `: ${redoLabel}` : ''} (Ctrl+Y)`} data-testid="btn-redo">↷</button>
        </div>
        {isMap ? (
          <div className="tb-group">
            <button className="btn accent" onClick={() => runCommand('add-node')} title="Añadir nodo (N)" data-testid="btn-add-node">+ Nodo</button>
            <button className="btn" onClick={() => runCommand('group')} disabled={!hasSelection} title="Agrupar (Ctrl+G)">Agrupar</button>
            <LayoutButton />
          </div>
        ) : board ? (
          <div className="tb-group">
            <button className="btn accent" onClick={() => runCommand('add-task')} title="Añadir tarea (N)" data-testid="btn-add-task">+ Tarea</button>
            <button className="btn" onClick={() => runCommand('add-milestone')} title="Añadir hito" data-testid="btn-add-milestone">+ Hito</button>
            <button className="btn" onClick={() => runCommand('add-phase')} title="Añadir fase" data-testid="btn-add-phase">+ Fase</button>
          </div>
        ) : null}
        <div className="tb-group">
          <button className="btn" disabled={!hasSelection} onClick={() => runCommand('duplicate')} title="Duplicar (Ctrl+D)">Duplicar</button>
          <button className="btn" disabled={!hasSelection} onClick={() => runCommand('delete')} title="Eliminar (Supr)">Eliminar</button>
        </div>
        <div className="tb-group">
          <button className="btn icon" onClick={() => runCommand('zoom-out')} title="Alejar (Ctrl+-)">−</button>
          <button className="btn icon" onClick={() => runCommand('zoom-in')} title="Acercar (Ctrl++)">+</button>
          <button className="btn" onClick={() => runCommand('zoom-fit')} title="Ajustar a la ventana (Ctrl+0)">Ajustar</button>
          {!isMap && board && <button className="btn" onClick={() => runCommand('today')} title="Ir a hoy">Hoy</button>}
          <button className="btn icon" onClick={() => runCommand('find')} title="Buscar (Ctrl+F)" data-testid="btn-find">⌕</button>
        </div>
        <div className="tb-spacer" />
        <ApiPill />
        <div className="file-indicator" title={filePath ?? 'Sin guardar'} data-testid="file-indicator">
          {fileName(filePath)}
          {dirty && <span className="dirty-dot" title="Cambios sin guardar">●</span>}
        </div>
      </header>

      <BoardTabs />

      <main className="workspace">
        <div className="canvas-wrap">
          {board?.type === 'nodemap' && <NodeMapView board={board} />}
          {board?.type === 'roadmap' && <RoadmapView board={board} />}
          <SearchBar />
        </div>
        {board && <PropertiesPanel board={board} />}
      </main>

      <footer className="statusbar">
        <span>{board ? `${board.type === 'nodemap' ? 'Mapa de nodos' : 'Hoja de ruta'} · revisión ${board.revision}` : ''}</span>
        <span className="tb-spacer" />
        <span>{dirty ? 'Cambios sin guardar' : filePath ? 'Guardado' : 'Nuevo proyecto'}</span>
      </footer>

      <Toasts />
      <AiSettingsDialog />
      <ConfirmDialog />
      <DropOverlay />
    </div>
  );
}

function ExportButton() {
  const [open, setOpen] = useState(false);
  const items: [string, string][] = [
    ['export-png', 'Imagen PNG (Ctrl+E)'],
    ['export-pdf', 'Documento PDF (Ctrl+P)'],
    ['export-svg', 'Imagen SVG'],
    ['export-json-board', 'JSON del tablero'],
    ['export-json-project', 'JSON del proyecto'],
    ['import-json', 'Importar JSON…'],
  ];
  return (
    <div className="split">
      <button className="btn" onClick={() => setOpen(!open)} title="Exportar el tablero completo o importar JSON" data-testid="btn-export">Exportar ▾</button>
      {open && (
        <div className="menu" onMouseLeave={() => setOpen(false)}>
          {items.map(([cmd, label]) => (
            <button key={cmd} className="menu-item" data-testid={`menu-${cmd}`} onClick={() => (setOpen(false), runCommand(cmd))}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function LayoutButton() {
  const [open, setOpen] = useState(false);
  const dirs: [LayoutDirection, string][] = [['LR', 'De izquierda a derecha'], ['TB', 'De arriba abajo'], ['RL', 'De derecha a izquierda'], ['BT', 'De abajo arriba']];
  return (
    <div className="split">
      <button className="btn" onClick={() => runCommand('layout')} title="Distribución automática (Ctrl+L)" data-testid="btn-layout">Distribuir</button>
      <button className="btn caret" onClick={() => setOpen(!open)} title="Dirección de la distribución">▾</button>
      {open && (
        <div className="menu" onMouseLeave={() => setOpen(false)}>
          {dirs.map(([d, label]) => (
            <button key={d} className="menu-item" onClick={() => (setOpen(false), runCommand('layout', d))}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchBar() {
  const search = useStore((s) => s.search);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (search.open) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [search.open]);
  if (!search.open) return null;
  return (
    <div className="searchbar" data-testid="searchbar">
      <input
        ref={ref}
        data-testid="search-input"
        placeholder="Buscar en el tablero…"
        value={search.query}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') stepSearch(e.shiftKey ? -1 : 1);
          if (e.key === 'Escape') closeSearch();
        }}
      />
      <span className="search-count" data-testid="search-count">{search.query ? (search.hits.length ? `${search.current + 1} de ${search.hits.length}` : 'Sin resultados') : ''}</span>
      <button className="btn icon" onClick={() => stepSearch(-1)} disabled={!search.hits.length} title="Anterior (Mayús+Enter)">↑</button>
      <button className="btn icon" onClick={() => stepSearch(1)} disabled={!search.hits.length} title="Siguiente (Enter)">↓</button>
      <button className="btn icon" onClick={() => closeSearch()} title="Cerrar (Esc)">×</button>
    </div>
  );
}

function BoardTabs() {
  const boards = useStore((s) => s.doc.boards);
  const activeId = useStore((s) => s.activeBoardId);
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <nav className="tabs" data-testid="board-tabs">
      {boards.map((b) => (
        <div key={b.id} className={`tab ${b.id === activeId ? 'active' : ''}`} data-board-id={b.id} onClick={() => setActiveBoard(b.id)} onDoubleClick={() => setRenaming(b.id)} title="Doble clic para renombrar">
          <span className="tab-kind">{b.type === 'nodemap' ? '◇' : '▭'}</span>
          {renaming === b.id ? (
            <input
              autoFocus
              className="tab-input"
              defaultValue={b.name}
              onBlur={(e) => {
                renameBoard(b.id, e.target.value);
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming(null);
              }}
            />
          ) : (
            <span>{b.name}</span>
          )}
          {boards.length > 1 && (
            <button className="tab-close" title="Eliminar tablero" onClick={(e) => { e.stopPropagation(); deleteBoard(b.id); }}>×</button>
          )}
        </div>
      ))}
      <button className="tab-add" onClick={() => runCommand('add-map')} title="Nuevo mapa de nodos" data-testid="btn-add-map">+ Mapa</button>
      <button className="tab-add" onClick={() => runCommand('add-roadmap')} title="Nueva hoja de ruta" data-testid="btn-add-roadmap">+ Hoja de ruta</button>
    </nav>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>
      ))}
    </div>
  );
}

function ConfirmDialog() {
  const req = useStore((s) => s.confirm);
  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') req.resolve(false);
      if (e.key === 'Enter') req.resolve(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]);
  if (!req) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" data-testid="confirm-dialog">
        <h3>{req.title}</h3>
        <p>{req.message}</p>
        <div className="modal-actions">
          <button className="btn" onClick={() => req.resolve(false)} data-testid="confirm-cancel">{req.cancelLabel ?? 'Cancelar'}</button>
          <button className={`btn ${req.danger ? 'danger' : 'accent'}`} autoFocus onClick={() => req.resolve(true)} data-testid="confirm-ok">{req.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
