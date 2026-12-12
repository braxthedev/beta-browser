'use strict';

const BLOCKED = new Set([
  'http', 'https', 'file', 'javascript', 'data', 'vbscript', 'about', 'chrome',
  'chrome-extension', 'devtools', 'beta', 'blob', 'filesystem', 'view-source',
  'resource', 'electron', 'shell', 'cmd', 'powershell', 'pwsh', 'wscript',
  'cscript', 'mshta', 'rundll32', 'reg', 'regedit', 'search-ms', 'ms-msdt', 'ms-appinstaller', 'itms-services'
]);

function parseExternalAppUrl(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw || raw.length > 2000) return { ok: false, reason: 'The app link is empty or too long.' };
  if (/[\r\n\0]/.test(raw)) return { ok: false, reason: 'The app link contains invalid characters.' };
  const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]{0,38}):/i);
  if (!schemeMatch) return { ok: false, reason: 'This app link is not a valid URL.' };
  const protocol = schemeMatch[1].toLowerCase();
  if (BLOCKED.has(protocol)) return { ok: false, reason: 'This link is not allowed to launch an external app.' };
  let normalized = raw;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return { ok: false, reason: 'App links containing credentials are blocked.' };
    normalized = parsed.href;
  } catch {
    // Some registered Windows schemes (notably Roblox Player) use an opaque
    // payload with plus-separated parameters and are not WHATWG URL-host syntax.
    const remainder = raw.slice(schemeMatch[0].length);
    const authority = remainder.startsWith('//') ? remainder.slice(2).split(/[/?#]/, 1)[0] : '';
    if (authority.includes('@')) return { ok: false, reason: 'App links containing credentials are blocked.' };
  }
  return { ok: true, url: normalized, protocol };
}

module.exports = { parseExternalAppUrl };
