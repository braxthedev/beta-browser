'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function createUpdateManifest({ version, installerPath, releaseDate = new Date() }) {
  if (!/^\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.-]+)?$/.test(String(version || ''))) {
    throw new Error('A valid semantic app version is required.');
  }
  const installer = fs.readFileSync(installerPath);
  if (installer.length < 10_000_000) throw new Error('Installer is unexpectedly small; refusing to generate update metadata.');
  const sha512 = crypto.createHash('sha512').update(installer).digest('base64');
  const fileName = path.basename(installerPath);
  const date = new Date(releaseDate);
  if (!Number.isFinite(date.getTime())) throw new Error('A valid release date is required.');
  return [
    `version: ${version}`,
    'files:',
    `  - url: ${fileName}`,
    `    sha512: ${sha512}`,
    `    size: ${installer.length}`,
    `path: ${fileName}`,
    `sha512: ${sha512}`,
    `releaseDate: '${date.toISOString()}'`,
    ''
  ].join('\n');
}

function main() {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const installer = path.join(root, 'release', 'BetaBrowserInstaller.exe');
  const blockmap = `${installer}.blockmap`;
  if (!fs.existsSync(installer)) throw new Error(`Missing Windows installer: ${installer}`);
  if (!fs.existsSync(blockmap)) throw new Error(`Missing NSIS blockmap: ${blockmap}`);
  const yaml = createUpdateManifest({ version: pkg.version, installerPath: installer });
  fs.writeFileSync(path.join(root, 'release', 'latest.yml'), yaml, 'utf8');
  console.log(`Generated release/latest.yml for Beta Browser ${pkg.version}.`);
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(`Update manifest generation failed: ${error.message}`); process.exitCode = 1; }
}

module.exports = { createUpdateManifest };
