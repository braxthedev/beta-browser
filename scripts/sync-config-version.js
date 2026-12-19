'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const configPath = path.join(root, 'browser-config.json');
const packagePath = path.join(root, 'package.json');
const updateConfigPath = path.join(root, 'update-config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const version = String(config.version || '').trim();
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('browser-config.json version must be a valid semantic version (for example 0.8.0).');
const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const updateConfig = JSON.parse(fs.readFileSync(updateConfigPath, 'utf8'));
let changed = false;
if (pkg.version !== version) { pkg.version = version; fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + '\n', 'utf8'); console.log(`Synchronized package.json version to ${version}.`); changed = true; }
if (updateConfig.version !== version) { updateConfig.version = version; fs.writeFileSync(updateConfigPath, JSON.stringify(updateConfig, null, 2) + '\n', 'utf8'); console.log(`Synchronized update-config.json version to ${version}.`); changed = true; }
if (!changed) console.log(`All version manifests are synchronized: ${version}.`);
