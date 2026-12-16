// Beta Browser 0.8.0 - verify the actual Electron/Chromium runtime.
// This helper intentionally does not look for resources/electron.asar: that
// file is not a required part of the Windows Electron distribution.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const electronRoot = path.join(root, 'node_modules', 'electron');
const electronPackage = path.join(electronRoot, 'package.json');
const installScript = path.join(electronRoot, 'install.js');
const dist = path.join(electronRoot, 'dist');
const force = process.argv.includes('--force');
const expectedVersion = require(path.join(root, 'package.json')).devDependencies?.electron;

// Core files that should be present in the official Windows Electron bundle.
// Keep checks focused on files that are shipped by the Electron binary archive.
const requiredFiles = [
  ['electron.exe', 1024 * 1024],
  ['electron_wer.dll', 100 * 1024],
  ['d3dcompiler_47.dll', 100 * 1024],
  ['dxcompiler.dll', 100 * 1024],
  ['ffmpeg.dll', 100 * 1024],
  ['icudtl.dat', 1024 * 1024],
  ['resources.pak', 100 * 1024],
  ['v8_context_snapshot.bin', 100 * 1024],
  ['snapshot_blob.bin', 100 * 1024],
  ['vk_swiftshader.dll', 100 * 1024],
  ['vk_swiftshader_icd.json', 10],
  ['vulkan-1.dll', 100 * 1024],
  ['chrome_100_percent.pak', 100 * 1024],
  ['chrome_200_percent.pak', 100 * 1024],
  [path.join('resources', 'default_app.asar'), 50 * 1024],
  [path.join('locales', 'en-US.pak'), 10 * 1024]
];

function findMissingFiles() {
  const missing = [];
  for (const [relative, minSize] of requiredFiles) {
    const target = path.join(dist, relative);
    try {
      const stat = fs.statSync(target);
      if (!stat.isFile() || stat.size < minSize) missing.push(relative);
    } catch {
      missing.push(relative);
    }
  }
  return missing;
}

function verifyDependencies() {
  // @electron/get uses semver during Electron's binary download. A damaged
  // semver folder otherwise produces an opaque MODULE_NOT_FOUND for functions/cmp.
  try {
    const semver = require('semver');
    semver.compare('1.0.0', '1.0.1');
  } catch (error) {
    throw new Error(`The npm dependency tree is incomplete (semver): ${error.message}. run BetaBrowser.vbs (or Run-BetaBrowser.ps1) to repair project packages before downloading Electron.`);
  }
  if (!fs.existsSync(electronPackage)) throw new Error('Electron npm package is missing. Run npm install --include=dev.');
  const actual = require(electronPackage).version;
  if (actual !== expectedVersion) throw new Error(`Electron version mismatch. Expected ${expectedVersion}; found ${actual}.`);
  try { require.resolve('electron-updater', { paths: [root] }); }
  catch { throw new Error('electron-updater is missing. Run npm install --include=dev.'); }
  if (!fs.existsSync(installScript)) throw new Error(`Electron installer is missing: ${installScript}`);
}

function installRuntime() {
  process.stdout.write(`Preparing Electron ${expectedVersion} and its bundled Chromium runtime...\n`);
  process.stdout.write('This is a one-time download. The launcher shows progress and stops after a bounded timeout.\n');
  const env = { ...process.env };
  // This project publishes an x64 Windows build. Pin the downloaded Electron
  // archive to x64 even when setup is launched from ARM64 Node.js.
  if (process.platform === 'win32') env.npm_config_arch = 'x64';
  delete env.ELECTRON_SKIP_BINARY_DOWNLOAD;
  if (force) env.force_no_cache = 'true';
  const result = spawnSync(process.execPath, [installScript], {
    cwd: root,
    env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 210000
  });
  if (result.error) throw new Error(`Electron installer failed: ${result.error.message}`);
  if (result.signal) throw new Error(`Electron installer was interrupted (${result.signal}).`);
  if (result.status !== 0) throw new Error(`Electron installer exited with code ${result.status}.`);
}

function main() {
  try {
    verifyDependencies();
    const missingBefore = findMissingFiles();
    if (!force && missingBefore.length === 0) {
      process.stdout.write(`Electron ${expectedVersion} and Chromium runtime are ready.\n`);
      return;
    }
    if (missingBefore.length) process.stdout.write(`Runtime files to prepare: ${missingBefore.join(', ')}\n`);
    installRuntime();
    const missingAfter = findMissingFiles();
    if (missingAfter.length) throw new Error(`Electron installer finished, but required files are still missing or incomplete: ${missingAfter.join(', ')}.`);
    process.stdout.write('Electron and Chromium runtime passed verification.\n');
  } catch (error) {
    process.stderr.write(`\nBETA_RUNTIME_ERROR: ${error.message}\n`);
    process.stderr.write('Check the latest electron-runtime log and your network or proxy connection.\n');
    process.exitCode = 1;
  }
}

main();
