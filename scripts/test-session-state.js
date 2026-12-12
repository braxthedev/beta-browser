'use strict';
const assert = require('node:assert/strict');
const { serializeTabForSession, extractHttpUrl, INTERNAL_NEW_TAB, safePanelStack } = require('../electron/session-state');

const siteContents = {
  isDestroyed: () => false,
  getURL: () => 'https://www.roblox.com/games/123',
  getTitle: () => 'Roblox Game'
};
const site = serializeTabForSession({
  id: 'site-1', url: 'https://www.roblox.com/', title: 'Old title', workspaceId: 'gaming',
  view: { webContents: siteContents }, internalBackStack: [], internalForwardStack: []
});
assert.equal(site.url, 'https://www.roblox.com/games/123', 'shutdown snapshot uses the current live website URL');
assert.equal(site.title, 'Roblox Game', 'shutdown snapshot uses the live document title');

const beta = serializeTabForSession({
  id: 'beta-1', url: 'beta://settings', title: 'Beta Settings', internalPage: 'settings',
  returnUrl: 'https://example.com/', returnTitle: 'Example', returnFavicon: 'https://example.com/favicon.ico',
  internalBackStack: ['home', 'shop'], internalForwardStack: ['rewards'],
  view: { webContents: { isDestroyed: () => false, getURL: () => 'https://example.com/', getTitle: () => 'Example' } }
});
assert.equal(beta.url, 'https://example.com/', 'built-in page preserves its underlying website for restoration');
assert.equal(beta.internalPage, 'settings');
assert.deepEqual(beta.internalBackStack, ['home', 'shop']);
assert.deepEqual(beta.internalForwardStack, ['rewards']);
assert.equal(serializeTabForSession({ id: 'nt', url: 'file:///app/newtab.html' }).url, INTERNAL_NEW_TAB);

const legacyHome = serializeTabForSession({
  id: 'legacy-home', url: 'https://example.com/old-page', title: 'Old Home Overlay', internalPage: 'home',
  returnUrl: 'https://example.com/old-page', returnTitle: 'Old page',
  view: { webContents: { isDestroyed: () => false, getURL: () => 'file:///BetaBrowser/electron/ui/newtab.html', getTitle: () => 'New Tab - Beta Browser' } }
});
assert.equal(legacyHome.internalPage, null, 'legacy Home panel must no longer serialize as an overlay panel');
assert.equal(legacyHome.url, INTERNAL_NEW_TAB, 'legacy Home panel restores the real Beta Home document in its tab');
assert.equal(legacyHome.title, 'New Tab', 'legacy Home panel receives the correct tab title');

assert.deepEqual(safePanelStack(['settings', '../oops', 'rewards']), ['settings', 'rewards']);
assert.equal(extractHttpUrl(['--type=renderer', 'C:/Beta Browser.exe', 'https://example.com/path?q=1']), 'https://example.com/path?q=1');
assert.equal(extractHttpUrl(['--disable-features=x', 'javascript:alert(1)']), null);
console.log('Session state tests passed: live tab URLs, built-in page overlay restore, navigation stacks and OS-opened web links.');
