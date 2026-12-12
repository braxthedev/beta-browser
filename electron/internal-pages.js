'use strict';

// Safe, local-only Beta Browser routes. These URLs never reach remote websites.
const PANEL_ROUTES = new Set([
  'settings', 'shop', 'creator', 'extensions', 'mods', 'bookmarks', 'history',
  'downloads', 'workspaces', 'rewards', 'tools', 'admin', 'updates', 'profile'
]);

const ALIASES = Object.freeze({
  home: 'newtab',
  market: 'shop',
  'beta-market': 'shop',
  'beta-settings': 'settings',
  'beta-creator': 'creator',
  'beta-extensions': 'extensions',
  appearance: 'mods',
  account: 'profile'
});

function resolveBetaRoute(input) {
  const value = String(input || '').trim();
  const match = /^beta:\/\/([a-z0-9-]+)\/?$/i.exec(value);
  if (!match) return null;

  const requested = match[1].toLowerCase();
  const route = ALIASES[requested] || requested;
  if (route === 'newtab') return { type: 'newtab', route, url: 'beta://newtab' };
  if (route === 'offline') return { type: 'offline', route, url: 'beta://offline' };
  if (PANEL_ROUTES.has(route)) return { type: 'panel', route, panel: route, url: `beta://${route}` };
  return null;
}

module.exports = { PANEL_ROUTES, resolveBetaRoute };
