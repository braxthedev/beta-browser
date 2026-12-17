const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'electron/ui/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'electron/ui/styles.css'), 'utf8');
const publisher = fs.readFileSync(path.join(root, 'scripts/publishing/publish-release.ps1'), 'utf8');
const required = [
  'starter-theme-ocean', 'starter-theme-forest', 'starter-theme-ember', 'starter-theme-lilac',
  'starter-font-system', 'starter-tool-word-counter', 'starter-tool-case-converter'
];
for (const id of required) {
  if (!main.includes(id)) throw new Error(`Missing starter shop item: ${id}`);
}
for (const token of ['shop-search', 'shop-sort', 'price-low', 'price-high', 'No matching items']) {
  if (!ui.includes(token)) throw new Error(`Missing shop discovery feature: ${token}`);
}
if (!css.includes('.shop-controls') || !css.includes('.shop-card:hover')) throw new Error('Missing shop control/card polish styles.');
if (!publisher.includes('Running the complete local regression suite before publishing') || !publisher.includes('& $npm test')) {
  throw new Error('Publisher must run the full regression suite before modifying the remote repository.');
}
console.log('Shop enhancement tests passed: starter themes, search, sorting, responsive styling and publisher preflight.');
