'use strict';

const GOOGLE_SEARCH_URL = 'https://www.google.com/search?q=';
const DEFAULT_BETAGO_SEARCH_URL = 'https://www.google.com/search?q={query}';
const SEARCH_ENGINES = Object.freeze({ google: GOOGLE_SEARCH_URL });

function normalizeSearchEngine(_value, _fallback = 'google') { return 'google'; }
function normalizeSearchTemplate(_value) { return DEFAULT_BETAGO_SEARCH_URL; }
function makeSearchUrl(query) {
  const text = String(query || '').trim();
  return text ? `${GOOGLE_SEARCH_URL}${encodeURIComponent(text)}` : null;
}
module.exports = { GOOGLE_SEARCH_URL, DEFAULT_BETAGO_SEARCH_URL, SEARCH_ENGINES, normalizeSearchEngine, normalizeSearchTemplate, makeSearchUrl };
