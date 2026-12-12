'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Keep the exact, known-working 1.5.5 preload detection: Electron's preload
// environment exposes the current document URL through globalThis.location.
// This bridge is exposed only for Beta Browser's bundled pages.
const currentUrl = String(globalThis.location?.href || '');

if (currentUrl.startsWith('file:') && currentUrl.includes('/electron/ui/newtab.html')) {
  contextBridge.exposeInMainWorld('betaNewTab', Object.freeze({
    search: (query) => ipcRenderer.invoke('newtab:search', String(query || '').slice(0, 300)),
    openRewards: () => ipcRenderer.invoke('newtab:open-rewards'),
    openSpeedTest: () => ipcRenderer.invoke('newtab:open-speed-test'),
    openAppearance: () => ipcRenderer.invoke('newtab:open-appearance')
  }));
}

if (currentUrl.startsWith('file:') && currentUrl.includes('/electron/ui/offline.html')) {
  contextBridge.exposeInMainWorld('betaOffline', Object.freeze({
    retry: () => ipcRenderer.invoke('offline:retry'),
    getState: () => ipcRenderer.invoke('offline:get-state'),
    completeGame: (gameId, score) => ipcRenderer.invoke('offline:complete-game', String(gameId || ''), Number(score) || 0)
  }));
}
