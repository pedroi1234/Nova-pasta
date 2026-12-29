const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('contaFlowManager', {
  getStatus: () => ipcRenderer.invoke('manager:get-status'),
  start: () => ipcRenderer.invoke('manager:start'),
  stop: () => ipcRenderer.invoke('manager:stop'),
  openSite: () => ipcRenderer.invoke('manager:open-site'),
  openConfig: () => ipcRenderer.invoke('manager:open-config'),
  checkUpdates: () => ipcRenderer.invoke('manager:check-updates'),
  onStatus: (listener) => {
    const handler = (_event, status) => listener(status)
    ipcRenderer.on('manager:status', handler)
    return () => ipcRenderer.removeListener('manager:status', handler)
  },
})
