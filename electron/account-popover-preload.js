'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('betaAccountPopover', Object.freeze({
  onData(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('account-popover:data', listener);
    return () => ipcRenderer.removeListener('account-popover:data', listener);
  },
  hover(inside) { ipcRenderer.send('account:popover-hover', !!inside); },
  openProfile() { ipcRenderer.send('account:popover-open-profile'); }
}));
