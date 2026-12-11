import React, { useEffect, useState } from 'react';
import { NodeMapBoard } from '../model/types';
import { duplicateOps } from '../model/ops';
import {
  activeBoard, addNodeMapBoard, applyOps, deleteBoard, isDirty, redo, renameBoard, setActiveBoard, setSelection, store, toast, undo, useStore,
} from './store';
import { bridge, fileName, newFile, openFile, openPath, requestClose, save, saveAs } from './files';
import { NodeMapView, mapViewCommands } from './components/NodeMapView';
import { PropertiesPanel } from './components/PropertiesPanel';

function deleteSelection() {
  const s = store.get();
  const b = activeBoard(s);
  if (!b || b.type !== 'nodemap' || !s.selection.length) return;
  const sel = new Set(s.selection);
  const nodes = b.nodes.filter((n) => sel.has(n.id));
  // Las conexiones de los nodos borrados se eliminan con ellos.
  const edges = b.edges.filter((e) => sel.has(e.id) && !sel.has(e.from) && !sel.has(e.to));
  applyOps(b.id, [...edges.map((e) => ({ op: 'delete_edge' as const, id: e.id })), ...nodes.map((n) => ({ op: 'delete_node' as const, id: n.id }))], nodes.length + edges.length > 1 ? 'Eliminar selección' : nodes.length ? 'Eliminar nodo' : 'Eliminar conexión');
  setSelection([]);
}

function duplicateSelection() {
  const s = store.get();
  const b = activeBoard(s);
  if (!b || b.type !== 'nodemap') return;
  const ids = b.nodes.filter((n) => s.selection.includes(n.id)).map((n) => n.id);
  if (!ids.length) return;
  const { ops } = duplicateOps(b, ids);
  applyOps(b.id, ops, ids.length > 1 ? 'Duplicar nodos' : 'Duplicar nodo', { select: 'created' });
}

function selectAll() {
  const b = activeBoard();
  if (b && b.type === 'nodemap') setSelection([...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id)]);
}

function nudge(dx: number, dy: number) {
  const s = store.get();
  const b = activeBoard(s);
  if (!b || b.type !== 'nodemap') return;
  const nodes = b.nodes.filter((n) => s.selection.includes(n.id));
  if (nodes.length) applyOps(b.id, nodes.map((n) => ({ op: 'update_node' as const, id: n.id, x: n.x + dx, y: n.y + dy })), 'Mover nodos', { coalesceKey: 'nudge' });
}

export function runCommand(cmd: string, arg?: string) {
  switch (cmd) {
    case 'new': return void newFile();
    case 'open': return void openFile();
    case 'open-path': return arg ? void openPath(arg) : undefined;
    case 'save': return void save();
    case 'save-as': return void saveAs();
    case 'undo': return undo();
    case 'redo': return redo();
    case 'delete': return deleteSelection();
    case 'duplicate': return duplicateSelection();
    case 'select-all': return selectAll();
    case 'add-node': return mapViewCommands.addNodeAtCenter();
    case 'zoom-in': return mapViewCommands.zoomBy(1.2);
    case 'zoom-out': return mapViewCommands.zoomBy(1 / 1.2);
    case 'zoom-fit': return mapViewCommands.fit();
    case 'close-requested': return void requestClose();
  }
}

function isField(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

function onKeyDown(e: KeyboardEvent) {
  if (store.get().confirm) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  // Atajos de archivo: funcionan también con el foco en un campo de texto.
  if (mod && k === 's') { e.preventDefault(); return runCommand(e.shiftKey ? 'save-as' : 'save'); }
  if (mod && k === 'o') { e.preventDefault(); return runCommand('open'); }
  if (mod && k === 'n') { e.preventDefault(); return runCommand('new'); }
  if (isField(e.target)) return; // En los campos, Ctrl+Z, Supr, etc. editan el texto.
  if (mod && k === 'z') { e.preventDefault(); return runCommand(e.shiftKey ? 'redo' : 'undo'); }
  if (mod && k === 'y') { e.preventDefault(); return runCommand('redo'); }
  if (mod && k === 'd') { e.preventDefault(); return runCommand('duplicate'); }
  if (mod && k === 'a') { e.preventDefault(); return runCommand('select-all'); }
  if (mod && (k === '+' || k === '=')) { e.preventDefault(); return runCommand('zoom-in'); }
  if (mod && k === '-') { e.preventDefault(); return runCommand('zoom-out'); }
  if (mod && k === '0') { e.preventDefault(); return runCommand('zoom-fit'); }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); return runCommand('delete'); }
  if (k === 'n') { e.preventDefault(); return runCommand('add-node'); }
  if (k === 'escape') return setSelection([]);
  const step = e.shiftKey ? 40 : 8;
  if (k === 'arrowleft') { e.preventDefault(); return nudge(-step, 0); }
  if (k === 'arrowright') { e.preventDefault(); return nudge(step, 0); }
  if (k === 'arrowup') { e.preventDefault(); return nudge(0, -step); }
  if (k === 'arrowdown') { e.preventDefault(); return nudge(0, step); }
}

export function App() {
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

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">
          <span className="brand-mark">◆</span> HitoNexo
        </div>
        <div className="tb-group">
          <button className="btn" onClick={() => runCommand('new')} title="Nuevo proyecto (Ctrl+N)">Nuevo</button>
          <button className="btn" onClick={() => runCommand('open')} title="Abrir (Ctrl+O)" data-testid="btn-open">Abrir</button>
          <button className="btn" onClick={() => runCommand('save')} title="Guardar (Ctrl+S)" data-testid="btn-save">Guardar</button>
          <button className="btn" onClick={() => runCommand('save-as')} title="Guardar como (Ctrl+Mayús+S)">Guardar como</button>
        </div>
        <div className="tb-group">
          <button className="btn icon" disabled={!canUndo} onClick={() => runCommand('undo')} title={`Deshacer${undoLabel ? `: ${undoLabel}` : ''} (Ctrl+Z)`} data-testid="btn-undo">↶</button>
          <button className="btn icon" disabled={!canRedo} onClick={() => runCommand('redo')} title={`Rehacer${redoLabel ? `: ${redoLabel}` : ''} (Ctrl+Y)`} data-testid="btn-redo">↷</button>
        </div>
        {board?.type === 'nodemap' && (
          <div className="tb-group">
            <button className="btn accent" onClick={() => runCommand('add-node')} title="Añadir nodo (N)" data-testid="btn-add-node">+ Nodo</button>
            <button className="btn" disabled={!hasSelection} onClick={() => runCommand('duplicate')} title="Duplicar (Ctrl+D)">Duplicar</button>
            <button className="btn" disabled={!hasSelection} onClick={() => runCommand('delete')} title="Eliminar (Supr)">Eliminar</button>
          </div>
        )}
        {board?.type === 'nodemap' && (
          <div className="tb-group">
            <button className="btn icon" onClick={() => runCommand('zoom-out')} title="Alejar (Ctrl+-)">−</button>
            <button className="btn icon" onClick={() => runCommand('zoom-in')} title="Acercar (Ctrl++)">+</button>
            <button className="btn" onClick={() => runCommand('zoom-fit')} title="Ajustar a la ventana (Ctrl+0)">Ajustar</button>
          </div>
        )}
        <div className="tb-spacer" />
        <div className="file-indicator" title={filePath ?? 'Sin guardar'} data-testid="file-indicator">
          {fileName(filePath)}
          {dirty && <span className="dirty-dot" title="Cambios sin guardar">●</span>}
        </div>
      </header>

      <BoardTabs />

      <main className="workspace">
        {board?.type === 'nodemap' ? (
          <>
            <NodeMapView board={board as NodeMapBoard} />
            <PropertiesPanel board={board as NodeMapBoard} />
          </>
        ) : board ? (
          <div className="placeholder">
            <div className="empty-title">Hoja de ruta «{board.name}»</div>
            <p>La vista de línea temporal llegará en la siguiente fase. El contenido de este tablero se conserva intacto al guardar.</p>
          </div>
        ) : null}
      </main>

      <footer className="statusbar">
        <span>{board ? `${board.type === 'nodemap' ? 'Mapa de nodos' : 'Hoja de ruta'} · revisión ${board.revision}` : ''}</span>
        <span className="tb-spacer" />
        <span>{dirty ? 'Cambios sin guardar' : filePath ? 'Guardado' : 'Nuevo proyecto'}</span>
      </footer>

      <Toasts />
      <ConfirmDialog />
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
        <div key={b.id} className={`tab ${b.id === activeId ? 'active' : ''}`} onClick={() => setActiveBoard(b.id)} onDoubleClick={() => setRenaming(b.id)} title="Doble clic para renombrar">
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
      <button className="tab-add" onClick={() => addNodeMapBoard()} title="Nuevo mapa de nodos">+ Mapa</button>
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
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{req.title}</h3>
        <p>{req.message}</p>
        <div className="modal-actions">
          <button className="btn" onClick={() => req.resolve(false)}>Cancelar</button>
          <button className={`btn ${req.danger ? 'danger' : 'accent'}`} autoFocus onClick={() => req.resolve(true)}>{req.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export { toast };
