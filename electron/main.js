// Proceso principal de HitoNexo (Electron).
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { writeFileAtomic, readProjectFile } = require('./fileio');
const { ApiServer } = require('./apiServer');

const EXT = '.hitonexo';
app.setName('HitoNexo');
if (process.platform === 'win32') app.setAppUserModelId('com.hitonexo.desktop');
if (process.env.HITONEXO_USER_DATA) app.setPath('userData', process.env.HITONEXO_USER_DATA);

/** @type {BrowserWindow | null} */
let win = null;
let allowClose = false;
let rendererReady = false;
let pendingOpen = findFileArg(process.argv);

function findFileArg(argv) {
  for (const a of argv.slice(1)) {
    if (typeof a === 'string' && a.toLowerCase().endsWith(EXT)) {
      const p = path.resolve(a);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

if (!app.requestSingleInstanceLock()) {
  // Ya hay una ventana de HitoNexo: le pasa el archivo (doble clic) y termina.
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const file = findFileArg(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (file) sendCommand('open-path', file);
    }
  });
  app.whenReady().then(() => {
    createWindow();
    startApi();
  });
}

// --- API local para asistentes de IA ------------------------------------------------------

/** @type {ApiServer | null} */
let api = null;
let apiSeq = 0;
const apiPending = new Map();

function forwardToWindow(method, params, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (!win || win.isDestroyed() || !rendererReady) return reject(new Error('HitoNexo todavía no tiene un proyecto abierto. Reintenta en unos segundos.'));
    const id = ++apiSeq;
    const timer = setTimeout(() => {
      apiPending.delete(id);
      reject(new Error('HitoNexo no respondió a tiempo (¿quedó pendiente una confirmación en la ventana?).'));
    }, timeoutMs);
    apiPending.set(id, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
    win.webContents.send('api:request', { id, method, params });
  });
}

ipcMain.on('api:response', (_e, id, reply) => {
  const cb = apiPending.get(id);
  if (!cb) return;
  apiPending.delete(id);
  cb(reply && typeof reply.status === 'number' ? reply : { status: 500, body: { error: { code: 'INTERNAL', message: 'Respuesta no válida.' } } });
});

function startApi() {
  api = new ApiServer({
    configPath: path.join(app.getPath('userData'), 'api.json'),
    forward: forwardToWindow,
    appVersion: app.getVersion(),
    onStatus: (st) => win && !win.isDestroyed() && win.webContents.send('api:status', st),
  });
  if (process.env.HITONEXO_API_ENABLE === '1') api.settings.enabled = true;
  api.start().catch((e) => console.error('API local:', e));
}

ipcMain.handle('api:get-status', () => (api ? api.status() : null));
ipcMain.handle('api:update', async (_e, patch) => (api ? api.update(patch || {}) : null));
ipcMain.handle('api:mcp-info', () => {
  const mcpScript = app.isPackaged ? path.join(process.resourcesPath, 'mcp', 'hitonexo-mcp.js') : path.join(__dirname, '..', 'mcp', 'hitonexo-mcp.js');
  return { exePath: process.execPath, mcpScript, packaged: app.isPackaged };
});

function sendCommand(cmd, arg) {
  if (win && !win.isDestroyed()) win.webContents.send('app:command', cmd, arg);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 820,
    minHeight: 520,
    title: 'HitoNexo',
    backgroundColor: '#12110d',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  buildMenu();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));

  // No se navega fuera de la app; los enlaces externos se abren en el navegador.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    if (allowClose || !rendererReady) return;
    e.preventDefault();
    sendCommand('close-requested');
  });
  win.on('closed', () => {
    win = null;
  });
}

function buildMenu() {
  // Los atajos se muestran en el menú pero los gestiona la ventana (registerAccelerator: false)
  // para que funcionen igual con y sin menú y no interfieran con los campos de texto.
  const item = (label, cmd, accelerator) => ({ label, accelerator, registerAccelerator: false, click: () => sendCommand(cmd) });
  const template = [
    {
      label: '&Archivo',
      submenu: [
        item('Nuevo proyecto', 'new', 'CmdOrCtrl+N'),
        item('Abrir…', 'open', 'CmdOrCtrl+O'),
        { type: 'separator' },
        item('Guardar', 'save', 'CmdOrCtrl+S'),
        item('Guardar como…', 'save-as', 'CmdOrCtrl+Shift+S'),
        { type: 'separator' },
        { label: 'Salir', accelerator: 'Alt+F4', registerAccelerator: false, click: () => win && win.close() },
      ],
    },
    {
      label: '&Editar',
      submenu: [
        item('Deshacer', 'undo', 'CmdOrCtrl+Z'),
        item('Rehacer', 'redo', 'CmdOrCtrl+Y'),
        { type: 'separator' },
        { role: 'cut', label: 'Cortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Pegar' },
        { type: 'separator' },
        item('Duplicar', 'duplicate', 'CmdOrCtrl+D'),
        item('Eliminar selección', 'delete', 'Delete'),
        item('Seleccionar todo', 'select-all', 'CmdOrCtrl+A'),
        { type: 'separator' },
        item('Buscar…', 'find', 'CmdOrCtrl+F'),
      ],
    },
    {
      label: '&Insertar',
      submenu: [
        item('Nuevo mapa de nodos', 'add-map'),
        item('Nueva hoja de ruta', 'add-roadmap'),
        { type: 'separator' },
        item('Nodo (mapa)', 'add-node', 'N'),
        item('Agrupar nodos', 'group', 'CmdOrCtrl+G'),
        item('Desagrupar', 'ungroup', 'CmdOrCtrl+Shift+G'),
        item('Distribución automática', 'layout', 'CmdOrCtrl+L'),
        { type: 'separator' },
        item('Tarea (hoja de ruta)', 'add-task'),
        item('Hito (hoja de ruta)', 'add-milestone'),
        item('Fase (hoja de ruta)', 'add-phase'),
      ],
    },
    {
      label: '&Ver',
      submenu: [
        item('Acercar', 'zoom-in', 'CmdOrCtrl+Plus'),
        item('Alejar', 'zoom-out', 'CmdOrCtrl+-'),
        item('Ajustar a la ventana', 'zoom-fit', 'CmdOrCtrl+0'),
        item('Ir a hoy (hoja de ruta)', 'today'),
        { type: 'separator' },
        item('Asistentes de IA (API local y MCP)…', 'ai-settings'),
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Herramientas de desarrollo' }]),
      ],
    },
    {
      label: 'A&yuda',
      submenu: [
        {
          label: 'Acerca de HitoNexo',
          click: () =>
            dialog.showMessageBox(win, {
              type: 'info',
              title: 'Acerca de HitoNexo',
              message: `HitoNexo ${app.getVersion()}`,
              detail: 'Editor de hojas de ruta y mapas visuales de proyectos.\nFormato nativo: .hitonexo (JSON documentado).',
            }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// --- IPC --------------------------------------------------------------------------------------

ipcMain.on('app:version', (e) => {
  e.returnValue = app.getVersion();
});

const recoveryFile = () => path.join(app.getPath('userData'), 'recovery', 'session.json');

ipcMain.handle('app:renderer-ready', async () => {
  rendererReady = true;
  const openFile = pendingOpen;
  pendingOpen = null;
  let recovery = null;
  try {
    const raw = JSON.parse(await fs.promises.readFile(recoveryFile(), 'utf8'));
    if (raw && typeof raw.content === 'string') recovery = { filePath: raw.filePath || null, content: raw.content, savedAt: raw.savedAt };
  } catch {}
  return { openFile, recovery };
});

ipcMain.handle('recovery:write', async (_e, content, filePath) => {
  if (typeof content !== 'string') return;
  await fs.promises.mkdir(path.dirname(recoveryFile()), { recursive: true });
  await writeFileAtomic(recoveryFile(), JSON.stringify({ filePath: filePath || null, savedAt: new Date().toISOString(), content }));
});

ipcMain.handle('recovery:clear', async () => {
  await fs.promises.unlink(recoveryFile()).catch(() => {});
});

ipcMain.on('app:set-title', (_e, title, dirty) => {
  if (!win) return;
  win.setTitle(String(title));
  if (process.platform === 'darwin') win.setDocumentEdited(!!dirty);
});

ipcMain.on('app:confirm-close', () => {
  allowClose = true;
  if (win) win.close();
});

const filters = [
  { name: 'Proyecto HitoNexo', extensions: ['hitonexo'] },
  { name: 'Todos los archivos', extensions: ['*'] },
];

ipcMain.handle('file:open-dialog', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Abrir proyecto', filters, properties: ['openFile'] });
  if (res.canceled || !res.filePaths[0]) return null;
  const filePath = res.filePaths[0];
  return { filePath, content: await readProjectFile(filePath) };
});

ipcMain.handle('file:read', async (_e, filePath) => {
  if (typeof filePath !== 'string' || !filePath) throw new Error('Ruta no válida.');
  const p = path.resolve(filePath);
  return { filePath: p, content: await readProjectFile(p) };
});

function ensureExt(p) {
  return p.toLowerCase().endsWith(EXT) ? p : p + EXT;
}

ipcMain.handle('file:save', async (_e, filePath, content) => {
  if (typeof filePath !== 'string' || typeof content !== 'string') throw new Error('Datos de guardado no válidos.');
  const p = path.resolve(filePath);
  await writeFileAtomic(p, content);
  return { filePath: p };
});

ipcMain.handle('file:save-as', async (_e, suggestedName, content) => {
  if (typeof content !== 'string') throw new Error('Datos de guardado no válidos.');
  const res = await dialog.showSaveDialog(win, {
    title: 'Guardar proyecto como',
    defaultPath: path.join(app.getPath('documents'), String(suggestedName || 'Proyecto.hitonexo')),
    filters,
  });
  if (res.canceled || !res.filePath) return null;
  const p = ensureExt(res.filePath);
  await writeFileAtomic(p, content);
  return { filePath: p };
});

ipcMain.handle('dialog:unsaved', async (_e, name) => {
  const res = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'HitoNexo',
    message: `¿Quieres guardar los cambios de «${name}»?`,
    detail: 'Si no los guardas, se perderán.',
    buttons: ['Guardar', 'No guardar', 'Cancelar'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return ['save', 'discard', 'cancel'][res.response] || 'cancel';
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  if (api) api.stop();
});
