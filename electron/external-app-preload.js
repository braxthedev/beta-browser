'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let detailsListener = null;
contextBridge.exposeInMainWorld('externalAppPrompt', Object.freeze({
  onDetails(callback) {
    if (typeof callback !== 'function') return () => {};
    detailsListener = (_event, details) => callback(details);
    ipcRenderer.on('external-app:details', detailsListener);
    return () => { if (detailsListener) ipcRenderer.removeListener('external-app:details', detailsListener); detailsListener = null; };
  },
  respond(open, remember) {
    ipcRenderer.send('external-app:response', { open: open === true, remember: remember === true });
  }
}));
