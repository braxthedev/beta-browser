'use strict';
const fs = require('node:fs');
const path = require('node:path');
const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
const checks = [
  ['uses Electron default UA as source', /app\.userAgentFallback\s*\|\|\s*''/.test(main)],
  ['removes only the Electron product token', /replace\(\/\\sElectron\\\/\[\^\\s\]\+\/gi, ''\)/.test(main)],
  ['retains a normal browser UA fallback', /app\.userAgentFallback\s*=\s*websiteUserAgent/.test(main)],
  ['sets website UA for the browser session', /browserSession\.setUserAgent\(websiteUserAgent,\s*'en-US,en'\)/.test(main)]
];
let failures = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`);
  if (!passed) failures++;
}
if (failures) process.exit(1);
console.log('Website compatibility tests passed: Chrome-compatible UA without changing the bundled Chromium version.');
