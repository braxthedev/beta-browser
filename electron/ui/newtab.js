'use strict';

const $ = (selector) => document.querySelector(selector);
const form = $('#search-form');
const input = $('#search-input');
const params = new URLSearchParams(location.search);
const GOOGLE_SEARCH_URL = 'https://www.google.com/search?q=';
const providerLabel = $('#search-provider-label');
if (providerLabel) providerLabel.textContent = 'Google';

const safeJson = (value, fallback) => {
  try { const parsed = JSON.parse(value || ''); return parsed; } catch { return fallback; }
};
const safeUrl = (value) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
};
const themeColors = {
  accent: '--accent', background: '--bg', surface: '--surface', surface2: '--surface2', text: '--text', muted: '--muted'
};
for (const [parameter, variable] of Object.entries(themeColors)) {
  const color = params.get(parameter);
  if (/^#[0-9a-f]{6}$/i.test(color || '')) document.documentElement.style.setProperty(variable, color);
}

const fontChoices = ['System UI', 'Segoe UI', 'Arial', 'Georgia', 'Verdana', 'Tahoma', 'Consolas', 'Trebuchet MS'];
const font = params.get('uiFont') || 'System UI';
if (fontChoices.includes(font)) document.documentElement.style.setProperty('--font-family', font === 'System UI' ? '"Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif' : `"${font}", sans-serif`);
const backgrounds = ['mist', 'dawn', 'sage', 'lavender', 'midnight', 'sky'];
const background = params.get('backgroundStyle') || 'mist';
if (backgrounds.includes(background)) document.body.classList.add(`bg-${background}`);
const backgroundMode = ['preset','solid','gradient','image','video'].includes(params.get('backgroundMode')) ? params.get('backgroundMode') : 'preset';
document.body.dataset.homeBackgroundMode = backgroundMode;
const safeColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
document.documentElement.style.setProperty('--home-bg-color', safeColor(params.get('backgroundColor'), '#171c26'));
document.documentElement.style.setProperty('--home-gradient-start', safeColor(params.get('gradientStart'), '#34425f'));
document.documentElement.style.setProperty('--home-gradient-end', safeColor(params.get('gradientEnd'), '#111722'));
const angle = [0,45,90,135,180,225,270,315].includes(Number(params.get('gradientAngle'))) ? Number(params.get('gradientAngle')) : 135;
document.documentElement.style.setProperty('--home-gradient-angle', `${angle}deg`);
const mediaUrl = params.get('backgroundMedia') || '';
const mediaType = params.get('backgroundMediaType') || '';
if (mediaUrl.startsWith('file:') && mediaType === 'image' && backgroundMode === 'image') {
  const image = $('#home-background-image'); image.src = mediaUrl; $('#home-background-media').classList.add('visible','image-mode');
} else if (mediaUrl.startsWith('file:') && mediaType === 'video' && backgroundMode === 'video') {
  const video = $('#home-background-video'); video.src = mediaUrl; $('#home-background-media').classList.add('visible','video-mode');
  video.play().catch(() => { /* Autoplay may be disabled by the operating system. */ });
}

function renderClock() {
  const now = new Date();
  $('#clock').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  $('#clock-date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  $('#footer-timezone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
}

function renderGreeting() {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = (params.get('greetingName') || '').trim().slice(0, 32);
  $('#greeting').textContent = name ? `${greeting}, ${name}.` : 'Search without limits.';
  $('#level').textContent = Math.max(1, Number(params.get('level')) || 1);
  $('#credits').textContent = Math.max(0, Number(params.get('credits')) || 0).toLocaleString();
  $('#level-progress').style.width = `${Math.max(0, Math.min(100, Number(params.get('xpProgress')) || 0))}%`;
  $('#streak-count').textContent = Math.max(0, Number(params.get('streak')) || 0);
  $('.clock-block').classList.toggle('hidden', params.get('showClock') === 'false');
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function iconNode(item, className = 'site-icon') {
  const holder = document.createElement('span');
  holder.className = className;
  const favicon = safeUrl(item.favicon);
  if (favicon) {
    const image = document.createElement('img');
    image.src = favicon;
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => { holder.textContent = String(item.title || 'B').trim().slice(0, 1).toUpperCase(); };
    holder.appendChild(image);
  } else {
    holder.textContent = String(item.title || 'B').trim().slice(0, 1).toUpperCase() || 'B';
  }
  return holder;
}

function createSiteCard(item, kind = 'bookmark') {
  const url = safeUrl(item.url);
  if (!url) return null;
  const anchor = document.createElement('a');
  anchor.className = `site-card ${kind === 'recent' ? 'recent-card' : ''}`;
  anchor.href = url;
  anchor.title = item.title || url;
  const icon = iconNode(item, kind === 'recent' ? 'recent-image' : 'site-icon');
  const copy = document.createElement('span');
  copy.className = 'site-card-copy';
  const title = document.createElement('strong');
  title.textContent = String(item.title || url).slice(0, 56);
  const host = document.createElement('small');
  try { host.textContent = new URL(url).hostname.replace(/^www\./, ''); } catch { host.textContent = url; }
  copy.append(title, host);
  anchor.append(icon, copy);
  return anchor;
}

function renderBookmarks() {
  const grid = $('#quick-grid');
  grid.replaceChildren();
  const favorites = safeJson(params.get('favorites'), []);
  const links = Array.isArray(favorites) ? favorites.filter((item) => item && safeUrl(item.url)).slice(0, 10) : [];
  $('#bookmark-count').textContent = `${links.length} saved`;
  if (!links.length) {
    const empty = document.createElement('div');
    empty.className = 'section-empty';
    empty.textContent = 'Your bookmarks will show up here when you save a page.';
    grid.appendChild(empty);
  } else {
    for (const item of links) {
      const card = createSiteCard(item);
      if (card) grid.appendChild(card);
    }
  }
  $('#bookmarks-section').classList.toggle('hidden', params.get('showBookmarks') === 'false');
}

function renderRecent() {
  const grid = $('#recent-grid');
  grid.replaceChildren();
  const recent = safeJson(params.get('recent'), []);
  const pages = Array.isArray(recent) ? recent.filter((item) => item && safeUrl(item.url)).slice(0, 12) : [];
  if (!pages.length) {
    const empty = document.createElement('div');
    empty.className = 'section-empty';
    empty.textContent = 'Your recently visited pages will appear here.';
    grid.appendChild(empty);
  } else {
    for (const item of pages) {
      const card = createSiteCard(item, 'recent');
      if (card) grid.appendChild(card);
    }
  }
  $('#recent-section').classList.toggle('hidden', params.get('showRecent') === 'false');
}

function renderNetwork() {
  const result = safeJson(params.get('networkTest'), null);
  $('#home-ping').textContent = result?.pingMs != null ? result.pingMs : '--';
  $('#home-download').textContent = result?.downloadMbps != null ? result.downloadMbps : '--';
  $('#home-upload').textContent = result?.uploadMbps != null ? result.uploadMbps : '--';
  $('#connection-updated').textContent = result?.testedAt ? `Checked ${new Date(result.testedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'No test run yet';
}

const SEARCH_HISTORY_KEY = 'beta-search-history-v1';
function readSearchHistory() { try { const value = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]'); return Array.isArray(value) ? value.filter((item) => typeof item === 'string').slice(0, 12) : []; } catch { return []; } }
function saveSearchHistory(query) { const next = [query, ...readSearchHistory().filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, 12); try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next)); } catch { /* Storage may be disabled. */ } }
function renderSuggestions() {
  const box = $('#search-suggestions'); const q = input.value.trim().toLowerCase();
  const matches = q ? readSearchHistory().filter((item) => item.toLowerCase().includes(q)).slice(0, 5) : [];
  box.replaceChildren();
  if (!matches.length) { box.classList.add('hidden'); return; }
  for (const value of matches) { const button = document.createElement('button'); button.type = 'button'; button.className = 'suggestion-item'; button.textContent = value; button.addEventListener('click', () => { input.value = value; submitSearch(value); }); box.appendChild(button); }
  box.classList.remove('hidden');
}
async function submitSearch(raw) {
  const query = String(raw || '').trim(); if (!query) return;
  saveSearchHistory(query); $('#search-suggestions').classList.add('hidden');
  const bridge = window.betaNewTab;
  if (bridge?.search) {
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const navigated = await bridge.search(query);
      if (navigated) return;
    } catch (error) {
      console.warn('[Beta Home] Search bridge unavailable; using local provider fallback.', error);
    } finally {
      button.disabled = false;
    }
  }
  // Keep the 1.5.5 fallback path: even if the privileged bridge is unavailable,
  // the search box still works directly with the selected provider.
  const looksLikeAddress = !/\s/.test(query) && /^(localhost|127\.0\.0\.1|[\w-]+\.[a-z]{2,})(:\d+)?(\/.*)?$/i.test(query);
  const searchUrl = `${GOOGLE_SEARCH_URL}${encodeURIComponent(query)}`;
  location.href = /^https?:\/\//i.test(query) ? query : looksLikeAddress ? `https://${query}` : searchUrl;
}
form.addEventListener('submit', (event) => { event.preventDefault(); submitSearch(input.value); });
input.addEventListener('input', renderSuggestions);
input.addEventListener('focus', renderSuggestions);
input.addEventListener('keydown', (event) => { if (event.key === 'Escape') $('#search-suggestions').classList.add('hidden'); });
document.addEventListener('click', (event) => { if (!event.target.closest('.hero')) $('#search-suggestions').classList.add('hidden'); });
document.querySelectorAll('[data-query]').forEach((button) => button.addEventListener('click', () => submitSearch(button.dataset.query)));

$('#rewards-link').addEventListener('click', () => {
  if (window.betaNewTab?.openRewards) window.betaNewTab.openRewards();
  else input.focus();
});

$('#open-speed-test').addEventListener('click', () => {
  if (window.betaNewTab?.openSpeedTest) window.betaNewTab.openSpeedTest();
  else input.focus();
});

$('#customize-home')?.addEventListener('click', () => {
  if (window.betaNewTab?.openAppearance) window.betaNewTab.openAppearance();
  else input.focus();
});

// Site cards are ordinary links in this tab's WebContentsView, so the browser
// navigation policy routes them into the currently selected tab. No iframe proxy.


renderClock();
renderGreeting();
renderBookmarks();
renderRecent();
renderNetwork();
setInterval(renderClock, 15_000);
