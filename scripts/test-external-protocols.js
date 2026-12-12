'use strict';
const assert = require('node:assert/strict');
const { parseExternalAppUrl } = require('../electron/external-protocols');
const tests = [
  ['Roblox Player opaque launch links are recognized', 'roblox-player:1+launchmode:play+gameinfo:abc+launchtime:123', true, 'roblox-player'],
  ['Roblox Player authority-style launch links are recognized', 'roblox-player://1+launchmode:play+gameinfo:abc', true, 'roblox-player'],
  ['Roblox links are recognized', 'roblox://experiences/start?placeId=1', true, 'roblox'],
  ['Steam links are recognized', 'steam://run/730', true, 'steam'],
  ['Discord links are recognized', 'discord://-/invite/example', true, 'discord'],
  ['Spotify links are recognized', 'spotify:track:example', true, 'spotify'],
  ['Microsoft Teams links are recognized', 'msteams://teams.microsoft.com/l/meetup-join/example', true, 'msteams'],
  ['Mail links are recognized', 'mailto:test@example.com', true, 'mailto'],
  ['Web links stay in Beta Browser', 'https://example.com', false],
  ['File links are blocked', 'file:///C:/Windows/win.ini', false],
  ['JavaScript links are blocked', 'javascript:alert(1)', false],
  ['Command-shell links are blocked', 'cmd://start', false],
  ['Credential-bearing app URLs are blocked', 'steam://user:pass@run/730', false],
  ['Control characters are blocked', 'roblox-player:game\r\nstart', false],
  ['Oversized URLs are blocked', `roblox-player://${'x'.repeat(2100)}`, false]
];
for (const [name, input, expected, protocol] of tests) {
  const result = parseExternalAppUrl(input);
  assert.equal(result.ok, expected, `${name}: ${JSON.stringify(result)}`);
  if (expected && protocol) assert.equal(result.protocol, protocol, name);
  process.stdout.write(`PASS ${name}\n`);
}
const mainSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'electron', 'main.js'), 'utf8');
assert.match(mainSource, /function handlePageNavigationPolicy\(event, targetUrl, sourceContents, isMainFrame = true, allowedInternalFile = false\)[\s\S]*?isMainFrame === false && \(\/\^file:/, 'External app protocols from child frames must be routed through the permission-checked launcher.');
process.stdout.write(`\n${tests.length} external-protocol tests passed, including child-frame launch routing.\n`);
