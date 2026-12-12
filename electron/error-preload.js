'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('betaError', Object.freeze({
  restart: () => ipcRenderer.send('startup-error-action', 'restart'),
  close: () => ipcRenderer.send('startup-error-action', 'close')
}));
