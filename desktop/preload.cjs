// Gives the page the same “save”, “copy”, “update” and “theme” hooks the Mac app has, backed by app.cjs.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webkit', { messageHandlers: {
  save: { postMessage: (m) => ipcRenderer.invoke('save', { name: m.name, data: m.data }) },
  update: { postMessage: (name) => ipcRenderer.invoke('update', name) },
  theme: { postMessage: (mode) => ipcRenderer.invoke('theme', mode) },
  copy: { postMessage: (text) => ipcRenderer.invoke('copy', text) },
} });
