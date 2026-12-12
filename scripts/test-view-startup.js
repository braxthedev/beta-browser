'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron', 'main.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const checks = [
  ['native window starts hidden until the browser shell can initialize', /show:\s*false/.test(main.slice(main.indexOf('function createWindow()'), main.indexOf('function restoreTabs()')))],
  ['browser chrome is created before the active webpage as the base native view', /contentView\.addChildView\(chromeView\)/.test(main)],
  ['page views wait until UI-ready or the hard startup timeout', /if \(!mainUiReady && !startupFlowCompleted\) return;/.test(main)],
  ['UI-ready handshake attaches the active tab before startup completes', /mainUiReady = true;[\s\S]{0,260}syncActiveView\(\);[\s\S]{0,100}finishStartupLoading\('ready'\)/.test(main)],
  ['10-second timeout releases stale startup overlay state and attaches the active tab', /if \(reason === 'timeout' \|\| reason === 'manual-skip'\) \{[\s\S]{0,220}chromeOverlayOpen = false;[\s\S]{0,180}syncActiveView\(\);/.test(main)],
  ['content bounds are clamped to the remaining client area', /windowBounds\.width - safeX/.test(main) && /windowBounds\.height - safeY/.test(main)],
  ['startup fallback remeasures the central webpage rectangle from the loaded shell', /function recoverContentBoundsFromShell\(\)[\s\S]*?getElementById\('web-content'\)[\s\S]*?getBoundingClientRect\(\)/.test(main) && /recoverContentBoundsFromShell\(\)/.test(main)],
  ['browser shell is attached first and active tab is appended above it in the central page area', /function createWindow\(\)[\s\S]{0,2600}contentView\.addChildView\(chromeView\)/.test(main) && /function syncActiveView\(\)[\s\S]*?parent\.addChildView\(tab\.view\);[\s\S]{0,120}tab\.view\.setBounds\(lastContentBounds\)/.test(main)],
  ['browser chrome is rendered with a transparent web-content hole', /setBackgroundColor\('#00000000'\)/.test(main) && /#web-content \{[^}]*background: transparent/.test(fs.readFileSync(path.join(root, 'electron', 'ui', 'styles.css'), 'utf8'))],
  ['transparent webpage input proxy forwards validated pointer and wheel input', /id="page-input-proxy"/.test(fs.readFileSync(path.join(root, 'electron', 'ui', 'index.html'), 'utf8')) && /forwardPageInput/.test(fs.readFileSync(path.join(root, 'electron', 'preload.js'), 'utf8')) && /page:forward-input/.test(main) && /type === 'mouseDown' \|\| type === 'mouseMove'\) tab\.view\.webContents\.focus\(\)/.test(main) && /sendInputEvent\(input\)/.test(main)],
  ['window resize reapplies central content bounds without re-adding the shell above the page', /chromeView\.setBounds\(\{ x: 0, y: 0, width: bounds\.width, height: bounds\.height \}\);\s*syncActiveView\(\);/.test(main) && !/function syncActiveView\(\)[\s\S]*?\n}\nfunction applyContentBounds/.test(main)]
];
let failed = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`);
  if (!passed) failed += 1;
}
if (!pkg.scripts?.test?.includes('test:view-startup')) failed += 1;
if (failed) process.exitCode = 1;
else console.log(`View startup tests passed (${checks.length} regression checks).`);
