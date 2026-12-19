'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'electron/ui/styles.css'), 'utf8');
const pip = fs.readFileSync(path.join(root, 'electron/picture-in-picture.js'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'electron/newtab-preload.js'), 'utf8');
assert.match(main, /function createWindow\(\)[\s\S]{0,3000}contentView\.addChildView\(chromeView\)/,
  'The browser shell must be attached first as the permanent base native view.');
assert.match(main, /function syncActiveView\(\)[\s\S]*?parent\.addChildView\(tab\.view\);[\s\S]{0,120}tab\.view\.setBounds\(lastContentBounds\)/,
  'The active webpage must be appended above the shell in the central viewport.');
assert.doesNotMatch(main.match(/function syncActiveView\(\)[\s\S]*?\n}\nfunction applyContentBounds/)?.[0] || '', /addChildView\(chromeView\)/,
  'The shell must not be re-added above the webpage during view synchronization.');
assert.doesNotMatch(main, /parent\.addChildView\(tab\.view,\s*0\)[\s\S]{0,300}parent\.addChildView\(chromeView\)/,
  'The full-window chrome must never be re-added above the webpage.');
assert.match(main, /setAlwaysOnTop\(true, 'pop-up-menu'\)/);
assert.match(css, /#web-content \{[^}]*background: transparent/);
assert.match(pip, /z-index:2147483647/);
assert.match(main, /WebContentsView is an opaque native surface on Windows/);
assert.match(main, /Startup fallback \(\$\{reason\}\) released any stale shell overlay/, 'A failed UI-ready handshake must not leave the page detached forever.');
assert.match(main, /if \(panelOpen \|\| chromeOverlayOpen\)/, 'Only panels and modal overlays detach the native page; Home remains a native new-tab document.');
assert.doesNotMatch(main.match(/function syncActiveView\(\)[\s\S]*?\n}\nfunction applyContentBounds/)?.[0] || '', /tab\.url === INTERNAL_NEW_TAB/, 'Home must not be detached from the active native page view.');
assert.match(main, /ipcMain\.on\('ui:overlay-modal'/, 'Renderer modal state must be synchronized to the main view stack.');
assert.match(preload, /const currentUrl = String\(globalThis\.location\?\.href \|\| ''\)/,
  'The new-tab preload must define currentUrl before checking the bundled page URL.');
assert.match(preload, /globalThis\.location\?\.href/, 'The preload must obtain the local document URL from the Electron renderer window.');
console.log('Layering tests passed: websites and Home use the native central viewport; modal overlays detach pages when required.');
