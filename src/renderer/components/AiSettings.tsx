// Ajustes de la conexión con asistentes de IA: activar la API local, token y configuración MCP.
import React, { useEffect, useState } from 'react';
import { ApiStatus, bridge } from '../files';
import { setDialog, toast, useStore } from '../store';

let lastStatus: ApiStatus | null = null;
const listeners = new Set<(s: ApiStatus) => void>();
export function initApiStatus() {
  bridge().apiStatus().then((s) => s && publish(s));
  bridge().onApiStatus(publish);
}
function publish(s: ApiStatus) {
  lastStatus = s;
  listeners.forEach((l) => l(s));
}
export function useApiStatus(): ApiStatus | null {
  const [s, setS] = useState(lastStatus);
  useEffect(() => {
    listeners.add(setS);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

export function ApiPill() {
  const st = useApiStatus();
  const on = st?.enabled && st.running;
  return (
    <button className={`btn api-pill ${on ? 'on' : ''} ${st?.error ? 'err' : ''}`} onClick={() => setDialog('ai')} title="Conexión con asistentes de IA" data-testid="btn-ai">
      <span className="dot" /> IA {on ? 'conectable' : st?.error ? 'error' : 'desactivada'}
    </button>
  );
}

export function AiSettingsDialog() {
  const open = useStore((s) => s.dialog === 'ai');
  const st = useApiStatus();
  const [showToken, setShowToken] = useState(false);
  const [port, setPort] = useState('');
  const [mcp, setMcp] = useState<{ exePath: string; mcpScript: string; packaged: boolean } | null>(null);
  useEffect(() => {
    if (open) bridge().mcpInfo().then(setMcp);
    if (open && st) setPort(String(st.port));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open || !st) return null;

  const update = async (patch: Parameters<ReturnType<typeof bridge>['apiUpdate']>[0]) => {
    const s = await bridge().apiUpdate(patch);
    if (s) publish(s);
    if (s?.error) toast(s.error, 'error');
  };
  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => toast(`${what} copiado al portapapeles`));

  const mcpConfig = mcp
    ? JSON.stringify(
        {
          mcpServers: {
            hitonexo: mcp.packaged
              ? { command: mcp.exePath, args: [mcp.mcpScript], env: { ELECTRON_RUN_AS_NODE: '1' } }
              : { command: 'node', args: [mcp.mcpScript] },
          },
        },
        null,
        2,
      )
    : '';

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setDialog(null)}>
      <div className="modal wide-modal" role="dialog" aria-modal="true" data-testid="ai-dialog">
        <h3>Asistentes de IA</h3>
        <p>
          Permite que un asistente compatible con MCP (o cualquier programa local) lea y edite el proyecto abierto. Los cambios aparecen al momento y cada lote
          se deshace con un solo Ctrl+Z. La API solo escucha en este equipo (127.0.0.1) y exige un token.
        </p>
        <label className="toggle">
          <input type="checkbox" data-testid="ai-enable" checked={st.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          <span>Activar la API local</span>
          <span className={`api-state ${st.running ? 'on' : ''}`}>{st.enabled ? (st.running ? `Escuchando en ${st.url}` : st.error ?? 'Iniciando…') : 'Desactivada'}</span>
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Puerto</span>
            <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} onBlur={() => Number(port) !== st.port && update({ port: Number(port) })} />
          </label>
          <label className="field" style={{ flex: 3 }}>
            <span className="field-label">Token</span>
            <div className="token-row">
              <input readOnly value={showToken ? st.token : '•'.repeat(24)} data-testid="ai-token" />
              <button className="btn" onClick={() => setShowToken(!showToken)}>{showToken ? 'Ocultar' : 'Mostrar'}</button>
              <button className="btn" onClick={() => copy(st.token, 'Token')}>Copiar</button>
              <button className="btn" onClick={() => update({ regenerateToken: true })} title="Los clientes conectados tendrán que usar el nuevo token">Regenerar</button>
            </div>
          </label>
        </div>
        <div className="field">
          <span className="field-label">Configuración MCP (Claude Desktop y otros clientes)</span>
          <pre className="code">{mcpConfig}</pre>
          <div className="modal-actions left">
            <button className="btn" onClick={() => copy(mcpConfig, 'Configuración MCP')}>Copiar configuración</button>
          </div>
          <p className="props-hint">
            El adaptador lee el puerto y el token de <span className="mono">{st.configPath}</span>, así que no hace falta copiar el token en la configuración. Más
            detalles en docs/MCP.md.
          </p>
        </div>
        <div className="modal-actions">
          <button className="btn accent" onClick={() => setDialog(null)}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
