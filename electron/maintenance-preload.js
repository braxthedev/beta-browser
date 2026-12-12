"use strict";
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('betaMaintenance', Object.freeze({
  getStatus: () => ipcRenderer.invoke('maintenance:get-status'),
  refresh: () => ipcRenderer.invoke('maintenance:refresh'),
  disableLocal: (code) => ipcRenderer.invoke('maintenance:disable-local', String(code || '').slice(0, 80)),
  disableGlobal: (token) => ipcRenderer.invoke('maintenance:disable-global', String(token || '').slice(0, 512)),
  close: () => ipcRenderer.invoke('maintenance:close'),
  restart: () => ipcRenderer.invoke('maintenance:restart'),
  onStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('maintenance:status', listener);
    return () => ipcRenderer.removeListener('maintenance:status', listener);
  }
}));
