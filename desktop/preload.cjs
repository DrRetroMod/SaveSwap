// Gives the page the same “save”, “copy” and “update” hooks the Mac app has, backed by app.cjs.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webkit', { messageHandlers: {
  save: { postMessage: (m) => ipcRenderer.invoke('save', { name: m.name, data: m.data }) },
  update: { postMessage: (name) => ipcRenderer.invoke('update', name) },
  copy: { postMessage: (text) => ipcRenderer.invoke('copy', text) },
} });
