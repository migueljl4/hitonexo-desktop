// Pantalla de inicio: se muestra al arrancar sin proyecto (y al cerrar el proyecto abierto).
// Crear, abrir, proyectos recientes, recuperar la sesión de un cierre inesperado y arrastrar
// un archivo .hitonexo a la ventana.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import logoUrl from '../../../build/icon-src/hitonexo.svg';
import { bridge, discardRecovery, fileName, newFile, openFile, openPath, openSample, RecentEntry, recoverSession } from '../files';
import { store, toast, useStore } from '../store';
import { ApiPill } from './AiSettings';
import { formatModified, isProjectPath, recentDisplayName } from '../recentFormat';

export function StartScreen() {
  const recovery = useStore((s) => s.pendingRecovery);
  const [recent, setRecent] = useState<RecentEntry[] | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const refresh = useCallback(async () => {
    try {
      setRecent(await bridge().recentList());
    } catch (e) {
      setRecent([]);
      toast(`No se pudo leer la lista de recientes: ${(e as Error).message}`, 'error');
    }
  }, []);

  useEffect(() => {
    refresh();
    // Al volver a la ventana se comprueba de nuevo qué archivos siguen existiendo.
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const remove = async (entry: RecentEntry) => {
    await bridge().recentRemove(entry.path);
    await refresh();
  };

  const removeMissing = async () => {
    await bridge().recentRemoveMissing();
    await refresh();
  };

  const open = async (entry: RecentEntry) => {
    if (!entry.exists) {
      toast(`No se encuentra «${fileName(entry.path)}». Puede que se haya movido o borrado.`, 'error');
      return;
    }
    await openPath(entry.path);
    // Si no se pudo abrir (archivo dañado, se canceló…), la lista refleja el estado actual.
    if (store.get().screen === 'start') refresh();
  };

  const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-recent-row]') ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
      rows[next]?.focus();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && i >= 0 && recent?.[i]) {
      e.preventDefault();
      remove(recent[i]).then(() => {
        const after = listRef.current?.querySelectorAll<HTMLElement>('[data-recent-row]');
        after?.[Math.min(i, after.length - 1)]?.focus();
      });
    }
  };

  const missing = recent?.filter((r) => !r.exists).length ?? 0;

  return (
    <div className="start" data-testid="start-screen">
      <div className="start-inner">
        <section className="start-side">
          <div className="start-brand">
            <img src={logoUrl} alt="" width={64} height={64} />
            <div>
              <div className="start-title">HitoNexo</div>
              <div className="start-tagline">Hojas de ruta y mapas visuales de proyectos</div>
            </div>
          </div>

          <h2 className="start-heading">Empezar</h2>
          <div className="start-actions">
            <button className="start-action primary" onClick={() => newFile()} data-testid="start-new">
              <span className="start-action-icon">＋</span>
              <span className="start-action-text">
                <strong>Nuevo proyecto</strong>
                <small>Un proyecto vacío con un mapa de nodos</small>
              </span>
              <kbd>Ctrl+N</kbd>
            </button>
            <button className="start-action" onClick={() => openFile()} data-testid="start-open">
              <span className="start-action-icon">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.5 1.5h7.5v8h-13z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
              </span>
              <span className="start-action-text">
                <strong>Abrir proyecto…</strong>
                <small>Elige un archivo .hitonexo</small>
              </span>
              <kbd>Ctrl+O</kbd>
            </button>
            <button className="start-action" onClick={() => openSample()} data-testid="start-sample">
              <span className="start-action-icon">◇</span>
              <span className="start-action-text">
                <strong>Crear desde el ejemplo</strong>
                <small>Copia de «Lanzamiento», con mapa y hoja de ruta</small>
              </span>
            </button>
          </div>
          <p className="start-hint">También puedes arrastrar un archivo <span className="mono">.hitonexo</span> a esta ventana.</p>
          <div className="start-footer">
            <span className="start-version">HitoNexo {bridge().version}</span>
            <ApiPill />
          </div>
        </section>

        <section className="start-main">
          {recovery && (
            <div className="start-recovery" role="alert" data-testid="start-recovery">
              <div>
                <strong>HitoNexo no se cerró correctamente</strong>
                <p>
                  Hay una copia de «{fileName(recovery.filePath)}» con cambios sin guardar del {new Date(recovery.savedAt).toLocaleString('es-ES')}.
                </p>
              </div>
              <div className="start-recovery-actions">
                <button className="btn" onClick={() => discardRecovery()} data-testid="start-recovery-discard">Descartar</button>
                <button className="btn accent" onClick={() => recoverSession()} data-testid="start-recovery-ok">Recuperar</button>
              </div>
            </div>
          )}

          <div className="start-recent-head">
            <h2 className="start-heading">Recientes</h2>
            {missing > 0 && (
              <button className="btn small" onClick={removeMissing} data-testid="recent-clean" title="Quitar de la lista los archivos que ya no existen">
                Limpiar no encontrados ({missing})
              </button>
            )}
          </div>

          {recent && recent.length === 0 && (
            <div className="start-empty" data-testid="recent-empty">
              Todavía no hay proyectos recientes. Los que abras o guardes aparecerán aquí.
            </div>
          )}
          {recent && recent.length > 0 && (
            <ul className="recent-list" ref={listRef} onKeyDown={onListKey} data-testid="recent-list" aria-label="Proyectos recientes">
              {recent.map((r) => (
                <li key={r.path} className={`recent ${r.exists ? '' : 'missing'}`}>
                  <button
                    className="recent-open"
                    data-recent-row
                    data-testid="recent-row"
                    data-path={r.path}
                    onClick={() => open(r)}
                    title={r.exists ? `Abrir ${r.path}` : `No se encuentra ${r.path}`}
                  >
                    <span className="recent-name">
                      {recentDisplayName(r)}
                      {!r.exists && <span className="recent-badge">No encontrado</span>}
                    </span>
                    <span className="recent-path">{r.path}</span>
                    <span className="recent-date">{r.exists ? `Modificado ${formatModified(r.modifiedAt)}` : ''}</span>
                  </button>
                  <button className="recent-remove" onClick={() => remove(r)} title="Quitar de la lista (Supr)" aria-label={`Quitar ${recentDisplayName(r)} de la lista`} data-testid="recent-remove">×</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** Aviso que cubre la ventana mientras se arrastra un archivo encima. */
export function DropOverlay() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setOver((e as CustomEvent<boolean>).detail);
    window.addEventListener('hitonexo-drag', on);
    return () => window.removeEventListener('hitonexo-drag', on);
  }, []);
  if (!over) return null;
  return (
    <div className="drop-overlay" data-testid="drop-overlay">
      <div>Suelta el archivo <span className="mono">.hitonexo</span> para abrirlo</div>
    </div>
  );
}

/** Permite abrir un .hitonexo arrastrándolo a la ventana (en la pantalla de inicio y en el editor). */
export function installFileDrop() {
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const signal = (v: boolean) => window.dispatchEvent(new CustomEvent('hitonexo-drag', { detail: v }));

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (depth++ === 0) signal(true);
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    if (--depth <= 0) {
      depth = 0;
      signal(false);
    }
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    signal(false);
    const files = [...(e.dataTransfer?.files ?? [])];
    const paths = files.map((f) => bridge().pathForFile(f)).filter(Boolean);
    const project = paths.find(isProjectPath);
    if (project) openPath(project);
    else toast('Solo se pueden abrir archivos .hitonexo.', 'error');
  });
}
