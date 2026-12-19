// Regression checks for the Veyro Windows setup window behavior.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const launcher = fs.readFileSync(path.join(root, 'tools', 'launcher', 'run-browser.ps1'), 'utf8');
const checks = [
  ['setup window is always-on-top while work is running', /\$form\.TopMost\s*=\s*\$true/.test(launcher)],
  ['setup window has no title-bar close or minimize controls', /\$form\.ControlBox\s*=\s*\$false/.test(launcher) && /\$form\.MinimizeBox\s*=\s*\$false/.test(launcher)],
  ['restart and close buttons begin hidden', /\$script:loaderRestartButton\.Visible\s*=\s*\$false/.test(launcher) && /\$script:loaderCloseButton\.Visible\s*=\s*\$false/.test(launcher)],
  ['controls are unlocked after 30 seconds', /\$script:loaderTimer\.Interval\s*=\s*30000/.test(launcher)],
  ['restart and close actions stop only the launched child processes', /function Invoke-LoaderAction/.test(launcher) && /taskkill\.exe \/PID \$child\.Id \/T \/F/.test(launcher)],
  ['launcher uses a unique Veyro 0.9.0 mutex', /VeyroLauncher090/.test(launcher)]
];
let failures = 0;
for (const [label, passed] of checks) { console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`); if (!passed) failures++; }
if (failures) process.exitCode = 1; else console.log(`Setup loader tests passed (${checks.length} checks).`);
