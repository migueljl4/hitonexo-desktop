import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App, runCommand } from './App';
import { bridge, fileName, openPath, recoverSession } from './files';
import { installFileDrop } from './components/StartScreen';
import { askConfirm, setPendingRecovery, setScreen, store } from './store';
import { startRecovery } from './recovery';
import { handleApi } from './apiHandler';
import { initApiStatus } from './components/AiSettings';

createRoot(document.getElementById('root')!).render(<App />);
initApiStatus();

bridge().onCommand((cmd, arg) => runCommand(cmd, arg));
installFileDrop();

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
  if (recovery && openFile) {
    // Se abrió con un archivo (doble clic) y además quedó una sesión sin guardar: se pregunta
    // antes de abrir el archivo, como siempre.
    const when = new Date(recovery.savedAt).toLocaleString('es-ES');
    const ok = await askConfirm({
      title: 'Recuperar el trabajo no guardado',
      message: `HitoNexo no se cerró correctamente. Hay una copia de «${fileName(recovery.filePath)}» con cambios sin guardar del ${when}. ¿Quieres recuperarla?`,
      confirmLabel: 'Recuperar',
      cancelLabel: 'Descartar',
    });
    if (ok) {
      setPendingRecovery(recovery);
      await recoverSession();
    } else {
      await bridge().clearRecovery();
    }
  } else if (recovery) {
    // Sin archivo que abrir: la pantalla de inicio ofrece recuperar la sesión.
    setPendingRecovery(recovery);
  }
  startRecovery();
  if (openFile) await openPath(openFile);
  // Sin proyecto abierto (ni por argumento ni recuperado): pantalla de inicio.
  if (store.get().screen === 'loading') setScreen('start');
}
boot();

// Acceso de solo lectura al estado para las pruebas automáticas y la depuración.
import { isDirty } from './store';
(window as any).__hitonexo = { state: () => store.get(), dirty: () => isDirty() };
