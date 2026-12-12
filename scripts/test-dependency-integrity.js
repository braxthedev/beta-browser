// Regression test: detect an incomplete semver package such as a missing
// node_modules/semver/functions/cmp.js before the Electron runtime installer runs.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const verifier = path.join(__dirname, 'verify-dependencies.js');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'beta-browser-deps-'));
const write = (relative, content) => {
  const target = path.join(temp, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
};

try {
  write('package.json', JSON.stringify({
    devDependencies: { electron: '45.7.0', 'electron-builder': '26.18.1' },
    dependencies: { 'electron-updater': '6.8.12' }
  }));
  write('node_modules/electron/package.json', JSON.stringify({ version: '45.7.0' }));
  write('node_modules/electron/install.js', '/* installer placeholder */');
  write('node_modules/electron-updater/package.json', JSON.stringify({ version: '6.8.12', main: 'index.js' }));
  write('node_modules/electron-updater/index.js', 'module.exports = {};');
  // Reproduce the user's failure: semver/index.js exists but its cmp helper is absent.
  write('node_modules/semver/package.json', JSON.stringify({ version: '7.7.2', main: 'index.js' }));
  write('node_modules/semver/index.js', "module.exports = { compare: require('./functions/cmp') };\n");

  const run = (mode = '--runtime') => spawnSync(process.execPath, [verifier, mode, '--root', temp], { encoding: 'utf8' });
  const broken = run();
  assert.notEqual(broken.status, 0, 'An incomplete semver package must fail dependency validation.');
  assert.match(broken.stderr, /semver package is incomplete or damaged/i);
  assert.match(broken.stderr, /functions[\\/]cmp/i);

  write('node_modules/semver/functions/cmp.js', 'module.exports = (a, b) => a === b ? 0 : (a < b ? -1 : 1);');
  const runtimeHealthy = run();
  assert.equal(runtimeHealthy.status, 0, runtimeHealthy.stderr || runtimeHealthy.stdout);
  assert.match(runtimeHealthy.stdout, /integrity check passed \(runtime\)/);

  write('node_modules/electron-builder/package.json', JSON.stringify({ version: '26.18.1', main: 'index.js' }));
  write('node_modules/electron-builder/index.js', 'module.exports = {};');
  const buildHealthy = run('--build');
  assert.equal(buildHealthy.status, 0, buildHealthy.stderr || buildHealthy.stdout);
  assert.match(buildHealthy.stdout, /integrity check passed \(build\)/);

  console.log('Dependency integrity regression tests passed: incomplete semver detected; repaired runtime and build dependencies accepted.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
