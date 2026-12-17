'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveBetaRoute } = require('../electron/internal-pages');

const cases = [
  ['new tab route', 'beta://newtab', 'newtab', 'newtab'],
  ['home alias', 'beta://home', 'newtab', 'newtab'],
  ['settings page', 'beta://settings', 'panel', 'settings'],
  ['market page', 'beta://market', 'panel', 'shop'],
  ['shop canonical page', 'beta://shop', 'panel', 'shop'],
  ['creator page', 'beta://creator', 'panel', 'creator'],
  ['extensions page', 'beta://extensions', 'panel', 'extensions'],
  ['appearance alias', 'beta://appearance', 'panel', 'mods'],
  ['downloads page', 'beta://downloads', 'panel', 'downloads'],
  ['history page', 'beta://history', 'panel', 'history'],
  ['bookmarks page', 'beta://bookmarks', 'panel', 'bookmarks'],
  ['rewards page', 'beta://rewards', 'panel', 'rewards'],
  ['tools page', 'beta://tools', 'panel', 'tools'],
  ['profile page', 'beta://profile', 'panel', 'profile'],
  ['account alias', 'beta://account', 'panel', 'profile'],
  ['workspaces page', 'beta://workspaces', 'panel', 'workspaces'],
  ['offline page', 'beta://offline', 'offline', 'offline'],
  ['unknown internal route is rejected', 'beta://unknown', null, null],
  ['remote URL is not treated as an internal route', 'https://example.com', null, null],
  ['malformed route is rejected', 'beta://settings/path', null, null]
];
for (const [name, input, expectedType, expectedRoute] of cases) {
  const result = resolveBetaRoute(input);
  assert.equal(result?.type ?? null, expectedType, name);
  assert.equal(result?.route ?? null, expectedRoute, name);
  process.stdout.write(`PASS ${name}\n`);
}

const root = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'electron/ui/app.js'), 'utf8');
assert.match(main, /resolveBetaRoute\(rawUrl\)/, 'main process must resolve internal routes while creating tabs');
assert.match(main, /panelFocus: requestedInternalPage && typeof options\.panelFocus === 'string'/, 'tab options must retain a one-shot panel focus hint');
assert.match(main, /send\('app:open-panel', \{ panel: tab\.internalPage/, 'activating a built-in tab must render its page');
assert.match(app, /function openPanel\(panel, focus = null\)[\s\S]*?api\.openBetaPage\(route, focus \? \{ panelFocus: focus \} : \{\}\)/, 'UI navigation must open built-in pages in the current tab');
assert.match(app, /function displayPanel\(panel, focus = null\)/, 'activating an internal tab must render without creating another tab');
assert.match(app, /activePanel === 'creator'[\s\S]*?panelHeader\('Veyro Creator', 'YOUR CREATOR DASHBOARD'\)/, 'Veyro Creator must render its own dashboard instead of the generic fallback');
assert.match(app, /data-action=\"open-creator\"[\s\S]*?case 'open-creator': openPanel\('creator'\)/, 'Beta Shop must offer a working navigation path to the dedicated Creator tab');
assert.match(main, /tab\.internalBackStack\.pop\(\)[\s\S]*?send\('app:open-panel'/, 'Back within internal-page history must repaint the correct page');
assert.doesNotMatch(main + app, /isBetaTab|BetaTab|beta-tab-router/, 'the special BetaTab feature must be completely removed');
assert.match(main, /function openBetaPage\([\s\S]*?let tab = getActiveTab\(\)/, 'built-in pages must reuse the currently selected normal tab');
assert.match(main, /function activateTab\(id\)[\s\S]*?loadTabContents\(tab\)/, 'tabs must lazy-load when activated for faster startup');
assert.match(main, /tab\.internalForwardStack\.pop\(\)[\s\S]*?send\('app:open-panel'/, 'Forward within internal-page history must repaint the correct page');
assert.match(main, /internalPage: tab\.internalPage \\|\\| null,/, 'named sessions must store internal page identity');
assert.match(main, /returnFavicon: tab\.internalPage \? \(tab\.returnFavicon \\|\\| ''\)/, 'saved sessions must retain the website icon behind a built-in page');
assert.match(main, /returnTitle: entry\.returnTitle \\|\\| entry\.title \\|\\| ''/, 'session restoration must restore the title behind a built-in page');
assert.match(main, /openBetaPage\('beta:\/\/rewards'/, 'new-tab Rewards shortcut must open in the current tab');
assert.match(main, /openBetaPage\('beta:\/\/tools', \{ workspaceId: tab\.workspaceId, panelFocus: 'speed-test' \}\)/, 'speed-test shortcut must open tools in the current tab and focus the test');
assert.match(app, /if \(tab\?\.internalPage\) \{[\s\S]*?api\.setPanelPage\(null\)/, 'closing an internal page must return to the same tab instead of closing it');
assert.match(app, /main-menu-button'[\s\S]*?openPanel\('settings'\)/, 'toolbar settings control must open a settings tab');
assert.match(app, /settings-toggle'[\s\S]*?settingsExpanded = !settingsExpanded/, 'sidebar settings control must only toggle the submenu');
assert.match(app, /beta-account-button'[\s\S]*?openPanel\('profile'\)/, 'Veyro Account button must open its profile page.');
process.stdout.write('\nCurrent-tab integration assertions passed.\n');
process.stdout.write(`\n${cases.length} internal route tests passed.\n`);

const mainSource = fs.readFileSync(path.join(root, 'electron', 'main.js'), 'utf8');
assert.match(mainSource, /const legacyHomePanel = options\.internalPage === 'home'/, 'legacy Home session tabs must migrate to the native new-tab document');
assert.match(mainSource, /const legacyHomePanel = entry\?\.internalPage === 'home'[\s\S]*?createTab\(legacyHomePanel \? INTERNAL_NEW_TAB/, 'restored Home entries must be routed to a real new-tab document');
console.log('PASS legacy Home session migration');
