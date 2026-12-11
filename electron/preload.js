const { contextBridge, ipcRenderer } = require('electron');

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
  onCommand: (cb) => ipcRenderer.on('app:command', (_e, cmd, arg) => cb(cmd, arg)),
});
