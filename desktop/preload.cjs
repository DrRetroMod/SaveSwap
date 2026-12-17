// Gives the page the same “save” and “copy” hooks the Mac app has, backed by main.cjs.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webkit', { messageHandlers: {
  save: { postMessage: (m) => ipcRenderer.invoke('save', { name: m.name, data: m.data }) },
  copy: { postMessage: (text) => ipcRenderer.invoke('copy', text) },
} });
