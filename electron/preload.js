const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('hitonexo', {
  version: ipcRenderer.sendSync('app:version'),
  platform: process.platform,
  openDialog: () => ipcRenderer.invoke('file:open-dialog'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  save: (filePath, content) => ipcRenderer.invoke('file:save', filePath, content),
  saveAs: (suggestedName, content) => ipcRenderer.invoke('file:save-as', suggestedName, content),
  askUnsaved: (name) => ipcRenderer.invoke('dialog:unsaved', name),
  setTitle: (title, dirty) => ipcRenderer.send('app:set-title', title, dirty),
  confirmClose: () => ipcRenderer.send('app:confirm-close'),
  rendererReady: () => ipcRenderer.invoke('app:renderer-ready'),
  writeRecovery: (content, filePath) => ipcRenderer.invoke('recovery:write', content, filePath),
  clearRecovery: () => ipcRenderer.invoke('recovery:clear'),
  onApiRequest: (cb) => ipcRenderer.on('api:request', (_e, req) => cb(req)),
  apiRespond: (id, reply) => ipcRenderer.send('api:response', id, reply),
  apiStatus: () => ipcRenderer.invoke('api:get-status'),
  apiUpdate: (patch) => ipcRenderer.invoke('api:update', patch),
  mcpInfo: () => ipcRenderer.invoke('api:mcp-info'),
  onApiStatus: (cb) => ipcRenderer.on('api:status', (_e, st) => cb(st)),
  exportFile: (opts) => ipcRenderer.invoke('export:file', opts),
  exportPdf: (opts) => ipcRenderer.invoke('export:pdf', opts),
  importDialog: () => ipcRenderer.invoke('import:dialog'),
  samplePath: () => ipcRenderer.invoke('app:sample-path'),
  recentList: () => ipcRenderer.invoke('recent:list'),
  recentAdd: (filePath, name) => ipcRenderer.invoke('recent:add', filePath, name),
  recentRemove: (filePath) => ipcRenderer.invoke('recent:remove', filePath),
  recentRemoveMissing: () => ipcRenderer.invoke('recent:remove-missing'),
  // Ruta en disco de un archivo arrastrado a la ventana ('' si no viene del disco).
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  onCommand: (cb) => ipcRenderer.on('app:command', (_e, cmd, arg) => cb(cmd, arg)),
});
