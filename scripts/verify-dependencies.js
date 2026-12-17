// Verify that npm has produced a complete project dependency tree.
// This specifically catches a damaged semver installation before Electron's
// install.js tries to load @electron/get and emits a confusing stack trace.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

function getArgValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const root = path.resolve(getArgValue('--root', path.resolve(__dirname, '..')));
const mode = process.argv.includes('--build') ? 'build' : 'runtime';
const errors = [];
let projectPackage;
try {
  projectPackage = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
} catch (error) {
  console.error(`Cannot read project package.json: ${error.message}`);
  process.exit(1);
}
const projectRequire = createRequire(path.join(root, 'package.json'));

function checkSemver() {
  try {
    const semver = projectRequire('semver');
    if (!semver || typeof semver.compare !== 'function') {
      throw new Error('The semver compare function is unavailable.');
    }
    if (semver.compare('1.0.0', '1.0.1') !== -1) {
      throw new Error('The semver compare function returned an unexpected result.');
    }
  } catch (error) {
    errors.push(`The installed semver package is incomplete or damaged: ${error.message}`);
  }
}

function checkPackageFile(relativePath, label, expectedVersion) {
  const file = path.join(root, 'node_modules', relativePath, 'package.json');
  try {
    const installed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (expectedVersion && installed.version !== expectedVersion) {
      errors.push(`${label} version mismatch: expected ${expectedVersion}, found ${installed.version || 'unknown'}.`);
    }
    return true;
  } catch (error) {
    errors.push(`${label} package is missing or unreadable: ${error.message}`);
    return false;
  }
}

function checkResolvable(name, label) {
  try {
    projectRequire.resolve(name);
  } catch (error) {
    errors.push(`${label} cannot be resolved: ${error.message}`);
  }
}

checkSemver();
const electronFound = checkPackageFile('electron', 'Electron', projectPackage.devDependencies?.electron);
if (electronFound && !fs.existsSync(path.join(root, 'node_modules', 'electron', 'install.js'))) {
  errors.push('Electron install.js is missing.');
}
checkResolvable('electron-updater', 'electron-updater');
checkPackageFile('electron-updater', 'electron-updater', projectPackage.dependencies?.['electron-updater']);

if (mode === 'build') {
  checkResolvable('electron-builder', 'electron-builder');
  checkPackageFile('electron-builder', 'electron-builder', projectPackage.devDependencies?.['electron-builder']);
}

if (errors.length) {
  console.error('Dependency integrity check failed:');
  for (const error of errors) console.error(` - ${error}`);
  console.error('The project launcher can repair this by rebuilding its node_modules folder.');
  process.exit(1);
}

console.log(`Dependency integrity check passed (${mode}): semver, Electron${mode === 'build' ? ', electron-builder' : ''} and electron-updater are complete.`);
