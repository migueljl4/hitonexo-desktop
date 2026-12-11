import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App, runCommand } from './App';
import { bridge, fileName, openPath } from './files';
import { askConfirm, loadDoc, toast } from './store';
import { parseProject } from '../model/format';
import { startRecovery } from './recovery';
import { handleApi } from './apiHandler';
import { initApiStatus } from './components/AiSettings';

createRoot(document.getElementById('root')!).render(<App />);
initApiStatus();

bridge().onCommand((cmd, arg) => runCommand(cmd, arg));

// Peticiones de la API local (asistentes de IA) reenviadas por el proceso principal.
bridge().onApiRequest(async (req) => {
  try {
    bridge().apiRespond(req.id, await handleApi(req));
  } catch (e) {
    bridge().apiRespond(req.id, { status: 500, body: { error: { code: 'INTERNAL', message: (e as Error).message } } });
  }
});

async function boot() {
  const { openFile, recovery } = await bridge().rendererReady();
  if (recovery) {
    const when = new Date(recovery.savedAt).toLocaleString('es-ES');
    const ok = await askConfirm({
      title: 'Recuperar el trabajo no guardado',
      message: `HitoNexo no se cerró correctamente. Hay una copia de «${fileName(recovery.filePath)}» con cambios sin guardar del ${when}. ¿Quieres recuperarla?`,
      confirmLabel: 'Recuperar',
      cancelLabel: 'Descartar',
    });
    if (ok) {
      try {
        loadDoc(parseProject(recovery.content), recovery.filePath, { dirty: true });
        toast('Sesión recuperada. Guarda para conservar los cambios.');
      } catch (e) {
        toast(`No se pudo recuperar la sesión: ${(e as Error).message}`, 'error');
      }
    } else {
      await bridge().clearRecovery();
    }
  }
  startRecovery();
  if (openFile) await openPath(openFile);
}
boot();

// Acceso de solo lectura al estado para las pruebas automáticas y la depuración.
import { store, isDirty } from './store';
(window as any).__hitonexo = { state: () => store.get(), dirty: () => isDirty() };
