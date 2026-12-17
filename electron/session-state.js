'use strict';

const INTERNAL_NEW_TAB = 'beta://newtab';
const INTERNAL_OFFLINE = 'beta://offline';

function normalizeSavedUrl(raw, fallback = INTERNAL_NEW_TAB) {
  const value = String(raw || '').trim();
  if (!value) return fallback;
  if (/^https?:\/\//i.test(value)) return value;
  if (value === INTERNAL_NEW_TAB || value === INTERNAL_OFFLINE) return value;
  if (/^file:/i.test(value) && /newtab\.html/i.test(value)) return INTERNAL_NEW_TAB;
  if (/^file:/i.test(value) && /offline\.html/i.test(value)) return INTERNAL_OFFLINE;
  return fallback;
}

function safePanelStack(value) {
  return Array.isArray(value)
    ? value.filter((page) => typeof page === 'string' && /^[a-z-]{1,32}$/.test(page)).slice(-50)
    : [];
}

function serializeTabForSession(tab) {
  const legacyHomePanel = tab?.internalPage === 'home';
  const internalPage = typeof tab?.internalPage === 'string' && !legacyHomePanel ? tab.internalPage : null;
  const contents = tab?.view?.webContents;
  let url = legacyHomePanel ? INTERNAL_NEW_TAB : (internalPage
    ? normalizeSavedUrl(tab.returnUrl, INTERNAL_NEW_TAB)
    : normalizeSavedUrl(tab.url, INTERNAL_NEW_TAB));
  let title = legacyHomePanel ? 'New Tab' : (internalPage ? (tab.returnTitle || tab.title || url) : (tab.title || url));

  // Read the live WebContents URL at shutdown. A page may have changed since
  // the last UI event, so the state snapshot must not rely only on stale tab.url.
  if (!legacyHomePanel && !internalPage && contents && !contents.isDestroyed?.()) {
    try {
      const liveUrl = normalizeSavedUrl(contents.getURL?.(), '');
      if (liveUrl) {
        url = liveUrl;
        title = contents.getTitle?.() || title || url;
      }
    } catch { /* Keep the last known safe URL when WebContents is closing. */ }
  }

  return {
    id: String(tab.id || ''),
    url,
    title: String(title || url).slice(0, 180),
    workspaceId: String(tab.workspaceId || 'personal'),
    pinned: !!tab.pinned,
    internalPage,
    returnFavicon: internalPage ? String(tab.returnFavicon || '').slice(0, 1800) : '',
    failedNavigationUrl: /^https?:\/\//i.test(String(tab.failedNavigationUrl || '')) ? String(tab.failedNavigationUrl).slice(0, 1800) : '',
    internalBackStack: safePanelStack(tab.internalBackStack),
    internalForwardStack: safePanelStack(tab.internalForwardStack)
  };
}

function extractHttpUrl(args) {
  for (const raw of Array.isArray(args) ? args : []) {
    const value = String(raw || '').trim().replace(/^"|"$/g, '');
    if (!/^https?:\/\//i.test(value) || value.length > 8192) continue;
    try {
      const parsed = new URL(value);
      if (!parsed.hostname || parsed.username || parsed.password) continue;
      return parsed.href;
    } catch { /* Ignore non-URL command-line arguments. */ }
  }
  return null;
}

module.exports = { INTERNAL_NEW_TAB, INTERNAL_OFFLINE, normalizeSavedUrl, safePanelStack, serializeTabForSession, extractHttpUrl };
