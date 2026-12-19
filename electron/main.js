'use strict';

const {
  app,
  BrowserWindow,
  BaseWindow,
  WebContentsView,
  ipcMain,
  session,
  dialog,
  shell,
  Menu,
  net,
  screen
} = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { execFile } = require('node:child_process');
const { parseExternalAppUrl: parseExternalAppUrlCore } = require('./external-protocols');
const { resolveBetaRoute } = require('./internal-pages');
const { PICTURE_IN_PICTURE_OVERLAY_SCRIPT } = require('./picture-in-picture');
const { serializeTabForSession, extractHttpUrl } = require('./session-state');
const { fetchMaintenanceStatus, setMaintenanceStatus } = require('./maintenance-service');

function readBrowserConfig() {
  const candidates = [path.join(app.getAppPath(), 'browser-config.json'), path.join(__dirname, '..', 'browser-config.json')];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* Try the next known packaged/development path. */ }
  }
  return {};
}
const BROWSER_CONFIG = readBrowserConfig();
const CONFIG_NUMBER = (key, fallback, min, max) => {
  const value = Number(BROWSER_CONFIG[key]);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
};

const APP_NAME = String(BROWSER_CONFIG.appName || 'Veyro').trim().slice(0, 40) || 'Veyro';
const ADMIN_ACCESS_CODE = 'SyntrixDevAccess2026';
const SYSTEM_MARKET_SELLER = 'beta-studio';
const FONT_CHOICES = ['System UI', 'Segoe UI', 'Arial', 'Georgia', 'Verdana', 'Tahoma', 'Consolas', 'Trebuchet MS'];
const TOOL_CHOICES = ['word-counter', 'case-converter', 'reading-checklist'];
const CREATOR_PUBLISHING_FEE = CONFIG_NUMBER('creatorPublishingFee', 100, 0, 100000);
const BETA_ACCOUNT_WELCOME_CREDITS = CONFIG_NUMBER('betaAccountWelcomeCredits', 100, 0, 100000);
const PARTITION = 'persist:beta-browser';
const { DEFAULT_BETAGO_SEARCH_URL, SEARCH_ENGINES, normalizeSearchEngine, normalizeSearchTemplate, makeSearchUrl } = require('./search-engines');

const INTERNAL_NEW_TAB = 'beta://newtab';
const INTERNAL_OFFLINE = 'beta://offline';
const INTERNAL_PANEL_TITLES = { settings: 'Beta Settings', shop: 'Veyro Market', creator: 'Veyro Creator', extensions: 'Beta Extensions', mods: 'Appearance Studio', bookmarks: 'Bookmarks', history: 'History', downloads: 'Downloads', workspaces: 'Workspaces', rewards: 'Rewards', tools: 'Browser Tools', admin: 'Admin Dashboard', updates: 'Update Center', profile: 'Veyro Account' };
const INTERNAL_PANEL_COLORS = { settings: '#8b94a6', shop: '#78a99c', creator: '#a88dca', extensions: '#91a5bd', mods: '#c69a7b', bookmarks: '#c5ad74', history: '#8194a8', downloads: '#7fa7c9', workspaces: '#81a98e', rewards: '#c99c68', tools: '#8c9dd0', admin: '#b67c83', updates: '#79a5a1', profile: '#9a91c6' };
let commandHoldTimer = null;

let mainWindow = null;
let startupFailureWindow = null;
let startupRestarting = false;
let startupTimeout = null;
let startupFlowCompleted = false;
let mainUiReady = false;
let pendingStartupUrl = extractHttpUrl(process.argv);
let defaultBrowserPromptRunning = false;
const STARTUP_LOADING_MAX_MS = 10000;
let chromeView = null;
let browserSession = null;
let activeTabId = null;
let panelOpen = false;
let chromeOverlayOpen = false;
let videoFullscreenTabId = null;
let lastContentBounds = { x: 70, y: 145, width: 900, height: 600 };
let state = null;
let stateFile = null;
let updateLogFile = null;
let runtimeLogFile = null;
let userFolders = null;
let persistTimer = null;
let updaterReady = false;
let connectivityCache = { online: null, checkedAt: 0 };
let adminUnlocked = false;
let adminFailedAttempts = 0;
let adminLockedUntil = 0;
let updateDownloaded = false;
let secondInstancePending = false;
let fatalErrorShown = false;
let externalAppPromptWindow = null;
let externalAppPromptResolve = null;
let accountPopoverWindow = null;
let accountPopoverReady = false;
let accountPopoverWantsVisible = false;
let accountPopoverHideTimer = null;
let accountPopoverAnchorRect = null;
let maintenanceWindow = null;
let maintenanceMode = false;
let remoteMaintenanceState = { configured: false, reachable: false, enabled: false, message: '' };
let maintenancePollTimer = null;
const tabs = new Map();
const activeDownloads = new Map();
const activeSpeedTests = new Map();

const DEFAULT_SETTINGS = {
  searchEngine: 'google',
  betaGoSearchUrl: DEFAULT_BETAGO_SEARCH_URL,
  theme: typeof BROWSER_CONFIG.defaultTheme === 'string' ? BROWSER_CONFIG.defaultTheme : 'soft-midnight',
  tabPosition: 'top',
  sidebarSide: 'left',
  restoreSession: BROWSER_CONFIG.restoreSession !== false,
  doNotTrack: true,
  autoCheckUpdates: BROWSER_CONFIG.autoCheckUpdates !== false,
  showBookmarksBar: false,
  compactTabs: false,
  buttonColor: '#34445a',
  buttonHoverColor: '#435875',
  reduceMotion: false,
  allowNotifications: false,
  allowCameraMicrophone: false,
  allowLocation: false,
  allowExternalAppLinks: true,
  startPage: 'beta://newtab',
  homeBackground: 'mist',
  homeBackgroundMode: 'preset',
  homeBackgroundColor: '#171c26',
  homeGradientStart: '#34425f',
  homeGradientEnd: '#111722',
  homeGradientAngle: 135,
  homeBackgroundMedia: '',
  homeBackgroundMediaType: '',
  homeGreeting: '',
  homeShowClock: true,
  homeShowBookmarks: true,
  homeShowRecent: true,
  homeRecentCount: 6,
  uiFont: 'System UI',
  bookmarkLayout: 'comfortable',
  bookmarkSort: 'manual',
  videoControlsEnabled: true,
  videoPipEnabled: true,
  videoFullscreenEnabled: true,
  videoButtonColor: '#283449',
  videoButtonHoverColor: '#4b6385',
  videoButtonShape: 'circle',
  sidebarWidth: 174,
  buttonShape: 'rounded',
  appIcon: 'veyro'
};

function defaultState() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    maintenance: { localEnabled: false, message: 'Veyro is temporarily unavailable for maintenance. Please come back later.' },
    tabs: [],
    activeTabId: null,
    bookmarks: [],
    history: [],
    downloads: [],
    extensions: [],
    workspaces: [
      { id: 'personal', name: 'Personal', color: '#7d9bc9' },
      { id: 'gaming', name: 'Gaming', color: '#7d9bc9' },
      { id: 'work', name: 'Work', color: '#78a18d' }
    ],
    activeWorkspaceId: 'personal',
    customThemes: [],
    bookmarkFolders: ['General', 'Work', 'Study', 'Personal'],
    rewards: { xp: CONFIG_NUMBER('startingXp', 0, 0, 100000000), credits: CONFIG_NUMBER('startingCredits', 50, 0, 100000000), streak: 0, lastDailyClaim: null, daily: { date: localDateKey(), searches: 0, searchRewardClaimed: false }, offlineGames: { date: localDateKey(), claimed: [], xpGranted: 0 }, ledger: [] },
    betaAccount: { id: null, displayName: '', email: '', description: '', avatarColor: '#7d9bc9', avatarDataUrl: '' },
    marketplace: { listings: [], purchases: [], installedTools: [], installedMods: [], installedExtensions: [] },
    toolsChecklist: [],
    updateLogs: [],
    savedSessions: [],
    networkTest: null,
    externalAppApprovals: [],
    defaultBrowserPromptShown: false,
    lastSessionSavedAt: null,
    lastSeenAppVersion: '',
    pendingUpdateNotice: null
  };
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLevelProgress(totalXp = 0) {
  let xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  let needed = 100;
  while (xp >= needed && level < 1000) {
    xp -= needed;
    level += 1;
    needed = 100 + (level - 1) * 25;
  }
  return { level, currentXp: xp, nextLevelXp: needed, progress: Math.max(0, Math.min(100, Math.round(xp / needed * 100))) };
}

function safeJsonRead(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    console.error(`[Beta] Could not read ${filePath}:`, error.message);
    return fallback;
  }
}

function safeJsonWrite(filePath, value) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(temp, filePath);
    return true;
  } catch (error) {
    console.error(`[Beta] Could not write ${filePath}:`, error.message);
    return false;
  }
}

function appendRuntimeLog(message) {
  try {
    const folder = runtimeLogFile ? path.dirname(runtimeLogFile) : path.join(app.getPath('userData'), 'Logs');
    fs.mkdirSync(folder, { recursive: true });
    const target = runtimeLogFile || path.join(folder, `application-${process.pid}.log`);
    fs.appendFileSync(target, `[${new Date().toISOString()}] ${String(message)}\n`, 'utf8');
  } catch { /* Logging must never prevent browser startup or shutdown. */ }
}

const APP_ICON_FILES = Object.freeze({ veyro: 'veyro.png', ocean: 'veyro-ocean.png', violet: 'veyro-violet.png', aurora: 'veyro-aurora.png', sunset: 'veyro-sunset.png' });
const APP_ICON_ICO_FILES = Object.freeze({ veyro: 'veyro.ico', ocean: 'veyro-ocean.ico', violet: 'veyro-violet.ico', aurora: 'veyro-aurora.ico', sunset: 'veyro-sunset.ico' });
function getAppIconPath(iconId = state?.settings?.appIcon || 'veyro') {
  const filename = APP_ICON_FILES[iconId] || APP_ICON_FILES.veyro;
  const candidate = app.isPackaged
    ? path.join(process.resourcesPath, 'app-icons', filename)
    : path.join(__dirname, '..', 'app-icons', filename);
  const fallback = app.isPackaged
    ? path.join(process.resourcesPath, 'app-icons', 'veyro.png')
    : path.join(__dirname, '..', 'app-icons', 'veyro.png');
  return fs.existsSync(candidate) ? candidate : fallback;
}
function applyNativeAppIcon() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const iconPath = getAppIconPath();
  try { mainWindow.setIcon(iconPath); } catch (error) { appendRuntimeLog(`Could not apply selected app icon: ${error.message}`); }
  try { mainWindow.setAppDetails({ appId: 'com.betabrowser.desktop', appIconPath: iconPath }); } catch (error) { appendRuntimeLog(`Could not update Windows taskbar icon: ${error.message}`); }
}

function repairInstalledShortcuts(iconId = state?.settings?.appIcon || 'veyro') {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const scriptPath = path.join(process.resourcesPath, 'repair-shortcuts.ps1');
  if (!fs.existsSync(scriptPath)) { appendRuntimeLog('Shortcut repair helper is missing from the installed resources.'); return; }
  const installDir = path.dirname(app.getPath('exe'));
  const icon = Object.prototype.hasOwnProperty.call(APP_ICON_ICO_FILES, iconId) ? iconId : 'veyro';
  execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-InstallDir', installDir, '-UserDataDir', app.getPath('userData'), '-IconId', icon], { windowsHide: true, timeout: 30000 }, (error, stdout, stderr) => {
    if (error) appendRuntimeLog(`Shortcut/icon refresh failed: ${error.message}; ${String(stderr || '').trim()}`);
    else appendRuntimeLog(`Veyro shortcuts refreshed for the ${icon} icon. ${String(stdout || '').trim()}`);
  });
}

ipcMain.on('startup-error-action', (event, action) => {
  if (!startupFailureWindow || startupFailureWindow.isDestroyed() || event.sender !== startupFailureWindow.webContents) return;
  if (action === 'restart') {
    startupRestarting = true;
    appendRuntimeLog('User selected Restart in the startup error window.');
    app.relaunch();
    app.exit(0);
  } else if (action === 'close') {
    appendRuntimeLog('User selected Close in the startup error window.');
    app.quit();
  }
});

function initializePaths() {
  const root = app.getPath('userData');
  userFolders = {
    root,
    extensions: path.join(root, 'Extensions'),
    themes: path.join(root, 'Mods', 'Themes'),
    homeBackgrounds: path.join(root, 'Home Backgrounds'),
    logs: path.join(root, 'Logs'),
    downloads: path.join(app.getPath('downloads'), 'Veyro')
  };
  for (const folder of Object.values(userFolders)) {
    fs.mkdirSync(folder, { recursive: true });
  }
  stateFile = path.join(root, 'browser-state.json');
  updateLogFile = path.join(userFolders.logs, 'update-logs.json');
  // One log per Electron process prevents concurrent instances from contending for a shared file.
  runtimeLogFile = path.join(userFolders.logs, `application-${process.pid}.log`);
}

function normalizeAvatarDataUrl(value) {
  const dataUrl = String(value || '');
  if (dataUrl.length > 1500000) return '';
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl) ? dataUrl : '';
}

function loadState() {
  const hasExistingProfile = !!stateFile && fs.existsSync(stateFile);
  const loaded = safeJsonRead(stateFile, {});
  const installedVersion = app.getVersion();
  const previousVersion = String(loaded.lastSeenAppVersion || '').slice(0, 40);
  const base = defaultState();
  state = {
    ...base,
    ...loaded,
    maintenance: { ...base.maintenance, ...(loaded.maintenance || {}), localEnabled: loaded.maintenance?.localEnabled === true, message: String(loaded.maintenance?.message || base.maintenance.message).replace(/[\u0000-\u001f]/g, ' ').slice(0, 240) },
    settings: {
      ...base.settings, ...(loaded.settings || {}), theme: loaded.settings?.theme || 'soft-midnight',
      appIcon: ['veyro','ocean','violet','aurora','sunset'].includes(loaded.settings?.appIcon) ? loaded.settings.appIcon : 'veyro',
      searchEngine: 'google',
      betaGoSearchUrl: DEFAULT_BETAGO_SEARCH_URL,
      homeBackgroundMode: ['preset','solid','gradient','image','video'].includes(loaded.settings?.homeBackgroundMode) ? loaded.settings.homeBackgroundMode : 'preset',
      homeBackgroundColor: /^#[0-9a-f]{6}$/i.test(String(loaded.settings?.homeBackgroundColor || '')) ? loaded.settings.homeBackgroundColor : base.settings.homeBackgroundColor,
      homeGradientStart: /^#[0-9a-f]{6}$/i.test(String(loaded.settings?.homeGradientStart || '')) ? loaded.settings.homeGradientStart : base.settings.homeGradientStart,
      homeGradientEnd: /^#[0-9a-f]{6}$/i.test(String(loaded.settings?.homeGradientEnd || '')) ? loaded.settings.homeGradientEnd : base.settings.homeGradientEnd,
      homeGradientAngle: [0,45,90,135,180,225,270,315].includes(Number(loaded.settings?.homeGradientAngle)) ? Number(loaded.settings.homeGradientAngle) : 135,
      homeBackgroundMedia: /^[a-z0-9-]+\.(?:png|jpe?g|webp|gif|mp4|webm|m4v)$/i.test(String(loaded.settings?.homeBackgroundMedia || '')) ? loaded.settings.homeBackgroundMedia : '',
      homeBackgroundMediaType: ['image','video'].includes(loaded.settings?.homeBackgroundMediaType) ? loaded.settings.homeBackgroundMediaType : ''
    },
    betaAccount: loaded.betaAccount && typeof loaded.betaAccount === 'object' ? {
      ...base.betaAccount, ...loaded.betaAccount,
      id: typeof loaded.betaAccount.id === 'string' ? loaded.betaAccount.id : null,
      displayName: String(loaded.betaAccount.displayName || '').slice(0, 40),
      email: String(loaded.betaAccount.email || '').slice(0, 254).toLowerCase(),
      description: String(loaded.betaAccount.description || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, 280),
      avatarDataUrl: normalizeAvatarDataUrl(loaded.betaAccount.avatarDataUrl)
    } : base.betaAccount,
    tabs: Array.isArray(loaded.tabs) ? loaded.tabs : [],
    bookmarks: Array.isArray(loaded.bookmarks) ? loaded.bookmarks : [],
    history: Array.isArray(loaded.history) ? loaded.history : [],
    downloads: Array.isArray(loaded.downloads) ? loaded.downloads.map((item) => item.status === 'downloading' ? { ...item, status: 'interrupted' } : item) : [],
    extensions: Array.isArray(loaded.extensions) ? loaded.extensions : [],
    workspaces: Array.isArray(loaded.workspaces) && loaded.workspaces.length ? loaded.workspaces : base.workspaces,
    customThemes: Array.isArray(loaded.customThemes) ? loaded.customThemes : [],
    bookmarkFolders: Array.isArray(loaded.bookmarkFolders) && loaded.bookmarkFolders.length ? loaded.bookmarkFolders : base.bookmarkFolders,
    rewards: { ...base.rewards, ...(loaded.rewards || {}), daily: { ...base.rewards.daily, ...(loaded.rewards?.daily || {}) }, offlineGames: { ...base.rewards.offlineGames, ...(loaded.rewards?.offlineGames || {}) }, ledger: Array.isArray(loaded.rewards?.ledger) ? loaded.rewards.ledger : [] },
    marketplace: { ...base.marketplace, ...(loaded.marketplace || {}), listings: Array.isArray(loaded.marketplace?.listings) ? loaded.marketplace.listings : [], purchases: Array.isArray(loaded.marketplace?.purchases) ? loaded.marketplace.purchases : [], installedTools: Array.isArray(loaded.marketplace?.installedTools) ? loaded.marketplace.installedTools : [], installedMods: Array.isArray(loaded.marketplace?.installedMods) ? loaded.marketplace.installedMods : [], installedExtensions: Array.isArray(loaded.marketplace?.installedExtensions) ? loaded.marketplace.installedExtensions : [] },
    toolsChecklist: Array.isArray(loaded.toolsChecklist) ? loaded.toolsChecklist : [],
    updateLogs: Array.isArray(loaded.updateLogs) ? loaded.updateLogs : safeJsonRead(updateLogFile, []),
    savedSessions: Array.isArray(loaded.savedSessions) ? loaded.savedSessions.slice(0, 30) : [],
    networkTest: loaded.networkTest && typeof loaded.networkTest === 'object' ? loaded.networkTest : null,
    externalAppApprovals: Array.isArray(loaded.externalAppApprovals) ? loaded.externalAppApprovals.filter((item) => item && typeof item.origin === 'string' && typeof item.protocol === 'string').slice(0, 300) : [],
    defaultBrowserPromptShown: loaded.defaultBrowserPromptShown === true,
    lastSessionSavedAt: typeof loaded.lastSessionSavedAt === 'string' ? loaded.lastSessionSavedAt : null,
    lastSeenAppVersion: previousVersion || (hasExistingProfile ? '' : installedVersion),
    pendingUpdateNotice: hasExistingProfile && previousVersion !== installedVersion
      ? { from: previousVersion || 'Previous version', to: installedVersion }
      : null
  };
  if (state.pendingUpdateNotice) {
    const alreadyLogged = state.updateLogs.some((entry) => entry?.type === 'version-update' && entry?.to === installedVersion);
    if (!alreadyLogged) {
      state.updateLogs.unshift({ id: crypto.randomUUID(), type: 'version-update', timestamp: new Date().toISOString(), from: state.pendingUpdateNotice.from, to: installedVersion, message: `Veyro updated to ${installedVersion}.` });
      state.updateLogs = state.updateLogs.slice(0, 100);
    }
  }
  ensureDailyState();
  ensureStarterMarketplace();
  if (!getThemeCatalog().some((theme) => theme.id === state.settings.theme)) state.settings.theme = 'soft-midnight';
  if (!state.workspaces.some((workspace) => workspace.id === state.activeWorkspaceId)) {
    state.activeWorkspaceId = state.workspaces[0].id;
  }
}

function persistNow() {
  if (!state) return;
  state.tabs = [...tabs.values()].map((tab) => serializeTabForSession(tab));
  state.activeTabId = activeTabId;
  state.lastSessionSavedAt = new Date().toISOString();
  safeJsonWrite(stateFile, state);
  safeJsonWrite(updateLogFile, state.updateLogs || []);
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow();
  }, 450);
}

function send(channel, payload) {
  if (!chromeView || chromeView.webContents.isDestroyed()) return;
  chromeView.webContents.send(channel, payload);
}

function snapshot() {
  return {
    appName: APP_NAME,
    version: app.getVersion(),
    creatorPublishingFee: CREATOR_PUBLISHING_FEE,
    pendingUpdateNotice: state.pendingUpdateNotice || null,
    startupLoading: !startupFlowCompleted,
    settings: state.settings,
    homeBackgroundMediaUrl: (() => {
      const name = path.basename(String(state.settings?.homeBackgroundMedia || ''));
      if (!name || !userFolders?.homeBackgrounds) return '';
      const candidate = path.join(userFolders.homeBackgrounds, name);
      return fs.existsSync(candidate) && path.dirname(candidate) === userFolders.homeBackgrounds ? pathToFileURL(candidate).toString() : '';
    })(),
    betaAccount: state.betaAccount,
    tabs: [...tabs.values()].map((tab) => publicTab(tab)),
    activeTabId,
    bookmarks: state.bookmarks,
    history: state.history.slice(0, 250),
    downloads: state.downloads.slice(0, 80),
    extensions: state.extensions,
    workspaces: state.workspaces,
    activeWorkspaceId: state.activeWorkspaceId,
    themes: getThemeCatalog(),
    updateLogs: state.updateLogs.slice(0, 100),
    bookmarkFolders: state.bookmarkFolders,
    rewards: rewardSnapshot(),
    marketplace: { ...state.marketplace, listings: state.marketplace.listings.slice(0, 120), purchases: state.marketplace.purchases.slice(0, 120) },
    toolsChecklist: state.toolsChecklist || [],
    savedSessions: state.savedSessions || [],
    networkTest: state.networkTest || null,
    updaterReady,
    updateDownloaded,
    isDefaultBrowser: isDefaultBrowser()
  };
}

function publicTab(tab) {
  return {
    id: tab.id,
    url: tab.url,
    title: tab.title,
    favicon: tab.favicon || '',
    workspaceId: tab.workspaceId,
    pinned: !!tab.pinned,
    failedNavigationUrl: tab.failedNavigationUrl || '',
    internalPage: tab.internalPage || null,
    loading: !!tab.loading,
    canGoBack: !!tab.canGoBack,
    canGoForward: !!tab.canGoForward
  };
}

function sendState() {
  send('app:state', snapshot());
  if (accountPopoverWindow && !accountPopoverWindow.isDestroyed() && accountPopoverReady) {
    accountPopoverWindow.webContents.send('account-popover:data', getAccountPopoverData());
  }
}

function sendTabs() {
  send('tabs:changed', {
    tabs: [...tabs.values()].map((tab) => publicTab(tab)),
    activeTabId,
    activeWorkspaceId: state.activeWorkspaceId
  });
  schedulePersist();
}

function toast(message, kind = 'info') {
  send('app:toast', { message: String(message), kind });
}

const EXTERNAL_PROTOCOL_LABELS = {
  'roblox-player': 'Roblox Player', roblox: 'Roblox', 'roblox-studio': 'Roblox Studio',
  steam: 'Steam', discord: 'Discord', spotify: 'Spotify', msteams: 'Microsoft Teams',
  'ms-teams': 'Microsoft Teams', zoommtg: 'Zoom', slack: 'Slack', vscode: 'Visual Studio Code',
  'vscode-insiders': 'Visual Studio Code Insiders', skype: 'Skype', whatsapp: 'WhatsApp',
  tg: 'Telegram', 'ms-windows-store': 'Microsoft Store', minecraft: 'Minecraft', epicgames: 'Epic Games'
};


function parseExternalAppUrl(rawUrl) {
  const result = parseExternalAppUrlCore(rawUrl);
  if (!result.ok) return result;
  return { ...result, appName: EXTERNAL_PROTOCOL_LABELS[result.protocol] || 'another installed app' };
}

function getExternalSourceOrigin(contents) {
  try {
    const source = new URL(contents?.getURL?.() || '');
    if (source.protocol === 'http:' || source.protocol === 'https:') return source.origin;
  } catch { /* Internal pages do not have a website origin. */ }
  return 'beta-browser://internal';
}

function askExternalAppPermission(info) {
  return new Promise((resolve) => {
    if (externalAppPromptWindow && !externalAppPromptWindow.isDestroyed()) {
      toast('An app permission window is already open. Finish that choice first.', 'warning');
      resolve({ open: false, remember: false });
      return;
    }
    const prompt = new BrowserWindow({
      width: 470, height: 330, minWidth: 470, minHeight: 330,
      title: 'Veyro - Open desktop app',
      frame: false, resizable: false, maximizable: false, minimizable: false,
      show: false, alwaysOnTop: true, autoHideMenuBar: true,
      backgroundColor: '#151d1a',
      webPreferences: {
        preload: path.join(__dirname, 'external-app-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true
      }
    });
    externalAppPromptWindow = prompt;
    externalAppPromptResolve = resolve;
    prompt.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    prompt.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('file:')) event.preventDefault(); });
    prompt.once('ready-to-show', () => { if (!prompt.isDestroyed()) { prompt.center(); prompt.show(); } });
    prompt.webContents.once('did-finish-load', () => {
      if (!prompt.isDestroyed()) prompt.webContents.send('external-app:details', {
        appName: info.appName,
        associatedApp: info.associatedApp || '',
        protocol: info.protocol,
        origin: info.origin,
        urlPreview: info.url.length > 125 ? `${info.url.slice(0, 122)}...` : info.url
      });
    });
    prompt.on('closed', () => {
      if (externalAppPromptWindow === prompt) externalAppPromptWindow = null;
      const finish = externalAppPromptResolve;
      externalAppPromptResolve = null;
      if (finish) finish({ open: false, remember: false });
    });
    prompt.loadFile(path.join(__dirname, 'ui', 'external-app.html')).catch((error) => {
      appendRuntimeLog(`Could not open the external-app permission window: ${error.stack || error.message}`);
      if (!prompt.isDestroyed()) prompt.close();
    });
  });
}

async function requestExternalAppLaunch(rawUrl, sourceContents) {
  const parsed = parseExternalAppUrl(rawUrl);
  if (!parsed.ok) {
    toast(parsed.reason, 'warning');
    return false;
  }
  if (state?.settings?.allowExternalAppLinks === false) {
    toast('Opening desktop apps from websites is disabled in Settings > Privacy.', 'warning');
    return false;
  }
  const origin = getExternalSourceOrigin(sourceContents);
  const alreadyApproved = (state.externalAppApprovals || []).some((item) => item.origin === origin && item.protocol === parsed.protocol);
  if (!alreadyApproved) {
    const associatedApp = typeof app.getApplicationNameForProtocol === 'function' ? app.getApplicationNameForProtocol(parsed.url) : '';
    const decision = await askExternalAppPermission({ ...parsed, origin, associatedApp });
    if (!decision.open) return false;
    if (decision.remember) {
      state.externalAppApprovals = [
        { origin, protocol: parsed.protocol, approvedAt: new Date().toISOString() },
        ...(state.externalAppApprovals || []).filter((item) => !(item.origin === origin && item.protocol === parsed.protocol))
      ].slice(0, 300);
      schedulePersist();
    }
  }
  try {
    const associatedApp = typeof app.getApplicationNameForProtocol === 'function' ? app.getApplicationNameForProtocol(parsed.url) : '';
    appendRuntimeLog(`External URL handler for '${parsed.protocol}': ${associatedApp || 'Windows default app association'}.`);
    await shell.openExternal(parsed.url, { activate: true, logUsage: true });
    appendRuntimeLog(`Opened external application protocol '${parsed.protocol}' from '${origin}'.`);
    toast(`Opening ${parsed.appName}...`, 'success');
    return true;
  } catch (error) {
    appendRuntimeLog(`Could not open external application URL '${parsed.url}': ${error.stack || error.message}`);
    toast(`Windows could not open ${parsed.appName}. Check that the app is installed and its link protocol is registered.`, 'error');
    return false;
  }
}

function routeWindowOpen(targetUrl, workspaceId, sourceContents) {
  if (/^https?:\/\//i.test(String(targetUrl || ''))) {
    createTab(targetUrl, { workspaceId: workspaceId || state.activeWorkspaceId });
    return;
  }
  void requestExternalAppLaunch(targetUrl, sourceContents);
}

function handlePageNavigationPolicy(event, targetUrl, sourceContents, isMainFrame = true, allowedInternalFile = false) {
  const target = String(targetUrl || '');
  // Roblox and some other desktop launchers navigate a hidden child frame to
  // their registered app protocol. Do not ignore those navigations merely
  // because they originate in an iframe; still block the navigation itself
  // and send the protocol through the same permission-checked launcher.
  if (/^https?:\/\//i.test(target)) return;
  if (isMainFrame === false && (/^file:/i.test(target) || !/^[a-z][a-z0-9+.-]*:/i.test(target))) return;
  if (allowedInternalFile && target.startsWith('file:') && (target.includes('/electron/ui/newtab.html') || target.includes('/electron/ui/offline.html'))) return;
  event.preventDefault();
  if (!target.startsWith('file:')) void requestExternalAppLaunch(target, sourceContents);
}

ipcMain.on('external-app:response', (event, rawDecision) => {
  const prompt = externalAppPromptWindow;
  if (!prompt || prompt.isDestroyed() || event.sender !== prompt.webContents || !externalAppPromptResolve) return;
  const decision = {
    open: rawDecision?.open === true,
    remember: rawDecision?.remember === true
  };
  const finish = externalAppPromptResolve;
  externalAppPromptResolve = null;
  externalAppPromptWindow = null;
  finish(decision);
  prompt.close();
});

function addUpdateLog(type, message, extra = {}) {
  const entry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    type,
    message: String(message),
    ...extra
  };
  state.updateLogs.unshift(entry);
  state.updateLogs = state.updateLogs.slice(0, 100);
  safeJsonWrite(updateLogFile, state.updateLogs);
  send('updates:event', { ...entry, logs: state.updateLogs, updateDownloaded });
  schedulePersist();
}

function getThemeCatalog() {
  const builtInDir = path.join(__dirname, '..', 'themes');
  const result = [];
  try {
    for (const file of fs.readdirSync(builtInDir).filter((name) => name.endsWith('.veyrotheme.json') || name.endsWith('.betatheme.json'))) {
      const theme = safeJsonRead(path.join(builtInDir, file), null);
      if (theme) result.push(theme);
    }
  } catch { /* packaged theme folder can be empty in a custom build */ }
  for (const id of state.customThemes) {
    const safeId = String(id).replace(/[^a-z0-9_-]/gi, '');
    const file = path.join(userFolders.themes, `${safeId}.veyrotheme.json`);
    const theme = safeJsonRead(file, null);
    if (theme) result.push(theme);
  }
  return result;
}

function getActiveThemeColors() {
  const fallback = { accent: '#7d9bc9', background: '#171b21', surface: '#1e242c', surface2: '#272f39', text: '#e8edf3', muted: '#9aa5b2' };
  const theme = getThemeCatalog().find((item) => item.id === state?.settings?.theme) || getThemeCatalog().find((item) => item.id === 'soft-midnight');
  const colors = theme?.colors || {};
  const result = {};
  for (const key of Object.keys(fallback)) {
    result[key] = /^#[0-9a-f]{6}$/i.test(String(colors[key] || '')) ? colors[key] : fallback[key];
  }
  return result;
}

function applyNativeTheme() {
  const colors = getActiveThemeColors();
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.setBackgroundColor(colors.background); } catch (error) { appendRuntimeLog(`Could not apply native window theme: ${error.message}`); }
  }
  if (accountPopoverWindow && !accountPopoverWindow.isDestroyed() && accountPopoverReady) {
    try { accountPopoverWindow.webContents.send('account-popover:data', getAccountPopoverData()); } catch { /* Popup may be closing. */ }
  }
}

function normalizeTheme(input) {
  if (!input || typeof input !== 'object') throw new Error('Theme file must contain a JSON object.');
  const name = String(input.name || 'Custom theme').trim().slice(0, 32);
  const id = String(input.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  const validColor = (value, fallback) => /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : fallback;
  return {
    id: id || `theme-${Date.now()}`,
    name: name || 'Custom theme',
    description: 'Custom Veyro theme',
    colors: {
      accent: validColor(input.colors?.accent, '#8c7cff'),
      background: validColor(input.colors?.background, '#0c0d16'),
      surface: validColor(input.colors?.surface, '#171927'),
      surface2: validColor(input.colors?.surface2, '#202438'),
      text: validColor(input.colors?.text, '#f2f3ff'),
      muted: validColor(input.colors?.muted, '#9297b3')
    },
    glow: input.glow !== false,
    ...(typeof input.backgroundImageDataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(input.backgroundImageDataUrl) && input.backgroundImageDataUrl.length <= 1_700_000 ? { backgroundImageDataUrl: input.backgroundImageDataUrl } : {})
  };
}

function ensureDailyState() {
  const today = localDateKey();
  if (!state.rewards || typeof state.rewards !== 'object') state.rewards = { xp: CONFIG_NUMBER('startingXp', 0, 0, 100000000), credits: CONFIG_NUMBER('startingCredits', 50, 0, 100000000), streak: 0, lastDailyClaim: null, daily: {}, ledger: [] };
  if (!state.rewards.daily || state.rewards.daily.date !== today) {
    state.rewards.daily = { date: today, searches: 0, searchRewardClaimed: false, visitedHosts: [], exploreRewardClaimed: false };
  }
  if (!Array.isArray(state.rewards.daily.visitedHosts)) state.rewards.daily.visitedHosts = [];
  state.rewards.daily.exploreRewardClaimed = !!state.rewards.daily.exploreRewardClaimed;
  if (!Array.isArray(state.rewards.ledger)) state.rewards.ledger = [];
  ensureOfflineGameState();
  state.rewards.xp = Math.max(0, Math.floor(Number(state.rewards.xp) || 0));
  state.rewards.credits = Math.max(0, Math.floor(Number(state.rewards.credits) || 0));
  state.rewards.streak = Math.max(0, Math.floor(Number(state.rewards.streak) || 0));
}

function ensureOfflineGameState() {
  const today = localDateKey();
  if (!state.rewards.offlineGames || state.rewards.offlineGames.date !== today) {
    state.rewards.offlineGames = { date: today, claimed: [], xpGranted: 0 };
  }
  if (!Array.isArray(state.rewards.offlineGames.claimed)) state.rewards.offlineGames.claimed = [];
  state.rewards.offlineGames.xpGranted = Math.max(0, Math.floor(Number(state.rewards.offlineGames.xpGranted) || 0));
}

function rewardSnapshot() {
  if (!state?.rewards) return { xp: 0, credits: 0, streak: 0, level: 1, currentXp: 0, nextLevelXp: 100, progress: 0, daily: { searches: 0, searchRewardClaimed: false, visitedHosts: [], exploreRewardClaimed: false }, lastDailyClaim: null };
  ensureDailyState();
  return { ...state.rewards, ...getLevelProgress(state.rewards.xp), daily: { ...state.rewards.daily, visitedHosts: [...(state.rewards.daily.visitedHosts || [])] }, offlineGames: { ...state.rewards.offlineGames, claimed: [...(state.rewards.offlineGames?.claimed || [])] }, ledger: state.rewards.ledger.slice(0, 30) };
}

function addCreditLedger(delta, reason) {
  if (!state.rewards.ledger) state.rewards.ledger = [];
  state.rewards.ledger.unshift({ id: crypto.randomUUID(), delta, reason: String(reason).slice(0, 100), createdAt: new Date().toISOString() });
  state.rewards.ledger = state.rewards.ledger.slice(0, 100);
}

function grantXp(amount) {
  const before = getLevelProgress(state.rewards.xp).level;
  state.rewards.xp = Math.max(0, (Number(state.rewards.xp) || 0) + Math.max(0, Math.floor(amount)));
  const after = getLevelProgress(state.rewards.xp).level;
  if (after > before) {
    const levelsGained = after - before;
    const bonus = levelsGained * 20;
    state.rewards.credits = (Number(state.rewards.credits) || 0) + bonus;
    addCreditLedger(bonus, `Level-up bonus (${levelsGained} level${levelsGained === 1 ? '' : 's'})`);
    toast(`Level up! You reached Level ${after} and earned ${bonus} bonus credits.`, 'success');
  }
}

function isSearchQuery(value) {
  const text = String(value || '').trim();
  if (!text || text === INTERNAL_NEW_TAB || /^https?:\/\//i.test(text) || /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return false;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(text)) return false;
  return /\s/.test(text) || !/^[\w-]+(\.[\w-]+)+(\:\d+)?(\/.*)?$/.test(text);
}

function recordSearch(query) {
  if (!isSearchQuery(query)) return;
  ensureDailyState();
  const daily = state.rewards.daily;
  daily.searches = Math.min(100, (Number(daily.searches) || 0) + 1);
  state.rewards.totalSearches = (Number(state.rewards.totalSearches) || 0) + 1;
  if (daily.searches <= 3) grantXp(5);
  if (daily.searches === 3 && !daily.searchRewardClaimed) {
    toast('Daily search challenge complete. Open Rewards to claim your bonus!', 'success');
  }
  sendState(); schedulePersist(); refreshOpenNewTabs();
}

function notePageVisit(url) {
  ensureDailyState();
  const host = (() => { try { return new URL(url).hostname; } catch { return url; } })();
  const visited = state.rewards.daily.visitedHosts || [];
  if (!visited.includes(host)) {
    visited.push(host);
    state.rewards.daily.visitedHosts = visited.slice(0, 30);
    if (visited.length <= 5) grantXp(2);
    if (visited.length === 5 && !state.rewards.daily.exploreRewardClaimed) {
      state.rewards.daily.exploreRewardClaimed = true;
      state.rewards.credits += 5;
      grantXp(15);
      addCreditLedger(5, 'Daily explore reward');
      toast('You explored five different sites: +5 credits!', 'success');
    }
  }
}

function getRecentSites(limit = 6) {
  const seen = new Set();
  const result = [];
  for (const entry of state.history || []) {
    if (!/^https?:\/\//i.test(String(entry.url || '')) || seen.has(entry.url)) continue;
    seen.add(entry.url);
    result.push({ title: String(entry.title || entry.url).slice(0, 80), url: entry.url, favicon: String(entry.favicon || ''), visitedAt: entry.visitedAt });
    if (result.length >= Math.max(1, Math.min(12, limit))) break;
  }
  return result;
}

function ensureStarterMarketplace() {
  if (!state.marketplace) state.marketplace = { listings: [], purchases: [], installedTools: [] };
  const starterItems = [
    { id: 'starter-font-system', name: 'Soft System Font', type: 'font', description: 'A clean built-in system font stack for a calm reading experience.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { fontFamily: 'System UI' }, featured: true },
    { id: 'starter-theme-ocean', name: 'Coastal Blue', type: 'theme', description: 'A cool blue palette with quiet surfaces and a clear accent.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { colors: { accent: '#72a9d8', background: '#111b28', surface: '#19283a', surface2: '#24364b', text: '#edf4fb', muted: '#a5b8ca' } }, featured: true },
    { id: 'starter-theme-forest', name: 'Forest Shade', type: 'theme', description: 'Muted greens and warm neutral surfaces for long browsing sessions.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { colors: { accent: '#8eb89b', background: '#17211c', surface: '#202d25', surface2: '#2b3b31', text: '#edf4ee', muted: '#aab9ae' } }, featured: false },
    { id: 'starter-theme-ember', name: 'Soft Ember', type: 'theme', description: 'A restrained warm accent over a deep charcoal interface.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { colors: { accent: '#e2a17e', background: '#211b1a', surface: '#302523', surface2: '#40312d', text: '#f7efeb', muted: '#c4aaa0' } }, featured: false },
    { id: 'starter-theme-lilac', name: 'Evening Lilac', type: 'theme', description: 'A soft violet highlight with balanced dark panels.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { colors: { accent: '#b7a3df', background: '#1d1a27', surface: '#292438', surface2: '#373148', text: '#f1edf8', muted: '#b8afc8' } }, featured: false },
    { id: 'starter-tool-word-counter', name: 'Word Counter', type: 'tool', description: 'Count words and characters in selected text or your own notes.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { toolType: 'word-counter' }, featured: true },
    { id: 'starter-tool-case-converter', name: 'Text Case', type: 'tool', description: 'Convert text to sentence case, upper case or lower case.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { toolType: 'case-converter' }, featured: false },
    { id: 'starter-tool-reading-checklist', name: 'Reading Checklist', type: 'tool', description: 'Keep a small local list of pages, topics or tasks to read later.', priceCredits: 0, sellerId: SYSTEM_MARKET_SELLER, sellerName: 'Beta Studio', payload: { toolType: 'reading-checklist' }, featured: false }
  ];
  if (!Array.isArray(state.marketplace.purchases)) state.marketplace.purchases = [];
  if (!Array.isArray(state.marketplace.installedTools)) state.marketplace.installedTools = [];
  for (const item of starterItems) {
    if (!state.marketplace.listings.some((entry) => entry.id === item.id)) state.marketplace.listings.push({ ...item, createdAt: new Date().toISOString(), source: 'built-in' });
  }
  // The two everyday text utilities and the system font are free starter items.
  for (const id of ['starter-font-system', 'starter-tool-word-counter', 'starter-tool-case-converter']) {
    if (!state.marketplace.purchases.some((entry) => entry.listingId === id)) state.marketplace.purchases.push({ listingId: id, purchasedAt: new Date().toISOString(), priceCredits: 0 });
  }
  for (const tool of ['word-counter', 'case-converter']) {
    if (!state.marketplace.installedTools.includes(tool)) state.marketplace.installedTools.push(tool);
  }
}

function normalizeMarketplaceListing(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Shop item data is invalid.');
  const type = String(raw.type || '').toLowerCase();
  if (!['theme', 'font', 'tool', 'mod', 'extension'].includes(type)) throw new Error('Choose a theme, font, tool, mod or safe add-on.');
  const name = String(raw.name || '').trim().slice(0, 42);
  if (name.length < 2) throw new Error('Give the item a name.');
  const description = String(raw.description || '').trim().slice(0, 180);
  const priceCredits = Math.floor(Number(raw.priceCredits) || 0);
  if (priceCredits < 0 || priceCredits > 100000) throw new Error('Price must be from 0 to 100,000 credits.');
  let payload;
  if (type === 'theme') {
    const theme = normalizeTheme({ ...raw.payload, name, id: `market-${crypto.randomUUID()}` });
    const backgroundImageDataUrl = typeof raw.payload?.backgroundImageDataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(raw.payload.backgroundImageDataUrl) && raw.payload.backgroundImageDataUrl.length <= 1_700_000 ? raw.payload.backgroundImageDataUrl : '';
    payload = { colors: theme.colors, glow: false, ...(backgroundImageDataUrl ? { backgroundImageDataUrl } : {}) };
  } else if (type === 'font') {
    const fontFamily = String(raw.payload?.fontFamily || 'System UI');
    if (!FONT_CHOICES.includes(fontFamily)) throw new Error('That font is not in the supported font list.');
    payload = { fontFamily };
  } else if (type === 'tool') {
    const toolType = String(raw.payload?.toolType || '');
    if (!TOOL_CHOICES.includes(toolType)) throw new Error('That tool type is not supported.');
    payload = { toolType };
  } else if (type === 'mod') {
    const tabDensity = String(raw.payload?.tabDensity || 'comfortable');
    const sidebarWidth = Number(raw.payload?.sidebarWidth || 174);
    const buttonShape = String(raw.payload?.buttonShape || 'rounded');
    if (!['comfortable', 'compact'].includes(tabDensity)) throw new Error('Choose a supported tab density.');
    if (![154, 174, 194, 214, 234].includes(sidebarWidth)) throw new Error('Choose a supported sidebar width.');
    if (!['rounded', 'pill', 'square'].includes(buttonShape)) throw new Error('Choose a supported button shape.');
    payload = { tabDensity, sidebarWidth, buttonShape };
  } else {
    const feature = String(raw.payload?.feature || '');
    if (!['quick-link', 'reading-checklist', 'word-counter', 'case-converter'].includes(feature)) throw new Error('Choose a supported safe add-on feature.');
    if (feature === 'quick-link') {
      const title = String(raw.payload?.title || '').trim().slice(0, 50);
      let parsed;
      try { parsed = new URL(String(raw.payload?.url || '')); } catch { throw new Error('Enter a valid HTTPS address for the quick link.'); }
      if (parsed.protocol !== 'https:' || !parsed.hostname || title.length < 2) throw new Error('Quick links require a name and a secure HTTPS address.');
      payload = { feature, title, url: parsed.toString() };
    } else payload = { feature };
  }
  return { name, description, type, priceCredits, payload };
}

function installMarketplaceItem(listing) {
  if (listing.type === 'theme') {
    const theme = normalizeTheme({ name: listing.name, id: `shop-${String(listing.id).replace(/[^a-z0-9_-]/gi, '').slice(0, 34)}`, description: listing.description, colors: listing.payload?.colors, backgroundImageDataUrl: listing.payload?.backgroundImageDataUrl, glow: false });
    safeJsonWrite(path.join(userFolders.themes, `${theme.id}.veyrotheme.json`), theme);
    if (!state.customThemes.includes(theme.id)) state.customThemes.push(theme.id);
    state.settings.theme = theme.id;
    applyNativeTheme();
  } else if (listing.type === 'font') {
    state.settings.uiFont = listing.payload.fontFamily;
  } else if (listing.type === 'tool') {
    if (!state.marketplace.installedTools.includes(listing.payload.toolType)) state.marketplace.installedTools.push(listing.payload.toolType);
  } else if (listing.type === 'mod') {
    state.settings.compactTabs = listing.payload.tabDensity === 'compact';
    state.settings.sidebarWidth = listing.payload.sidebarWidth;
    state.settings.buttonShape = listing.payload.buttonShape;
    if (!state.marketplace.installedMods.includes(listing.id)) state.marketplace.installedMods.push(listing.id);
  } else if (listing.type === 'extension') {
    const feature = listing.payload.feature;
    if (feature === 'quick-link') {
      if (!state.bookmarks.some((entry) => entry.url === listing.payload.url)) {
        state.bookmarks.unshift({ id: crypto.randomUUID(), title: listing.payload.title, url: listing.payload.url, folder: 'General', favicon: '', createdAt: new Date().toISOString() });
      }
    } else {
      const tool = feature === 'reading-checklist' ? 'reading-checklist' : feature;
      if (!state.marketplace.installedTools.includes(tool)) state.marketplace.installedTools.push(tool);
    }
    if (!state.marketplace.installedExtensions.some((entry) => entry.listingId === listing.id)) {
      state.marketplace.installedExtensions.push({ listingId: listing.id, name: listing.name, feature, installedAt: new Date().toISOString() });
    }
  }
}

function normalizeInput(value) {
  const text = String(value || '').trim();
  if (!text) return INTERNAL_NEW_TAB;
  if (text === INTERNAL_NEW_TAB || text.startsWith(`${INTERNAL_NEW_TAB}?`)) return INTERNAL_NEW_TAB;
  if (text === INTERNAL_OFFLINE) return INTERNAL_OFFLINE;
  const betaRoute = resolveBetaRoute(text);
  if (betaRoute) return betaRoute.url;
  if (/^(javascript|data|file|vbscript):/i.test(text)) return null;
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return null;
  if (!/\s/.test(text) && (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(text) || /^[\w-]+(\.[\w-]+)+(\:\d+)?(\/.*)?$/.test(text))) {
    return `https://${text}`;
  }
  return makeSearchUrl(text, state.settings) || INTERNAL_NEW_TAB;
}

function resolveInternalUrl(url, failedUrl = '') {
  if (url === INTERNAL_OFFLINE) {
    const internal = new URL(pathToFileURL(path.join(__dirname, 'ui', 'offline.html')).toString());
    if (/^https?:\/\//i.test(String(failedUrl || ''))) internal.searchParams.set('failedUrl', String(failedUrl).slice(0, 1800));
    return internal.toString();
  }
  if (url === INTERNAL_NEW_TAB || url.startsWith(`${INTERNAL_NEW_TAB}?`)) {
    const internal = new URL(pathToFileURL(path.join(__dirname, 'ui', 'newtab.html')).toString());
    internal.searchParams.set('engine', 'google');
    internal.searchParams.set('betaGoSearchUrl', DEFAULT_BETAGO_SEARCH_URL);
    const theme = getThemeCatalog().find((item) => item.id === state.settings.theme) || getThemeCatalog()[0];
    for (const key of ['accent', 'background', 'surface', 'surface2', 'text', 'muted']) {
      const color = theme?.colors?.[key];
      if (/^#[0-9a-f]{6}$/i.test(String(color || ''))) internal.searchParams.set(key, color);
    }
    const favorites = (state.bookmarks || [])
      .filter((item) => /^https?:\/\//i.test(String(item.url || '')))
      .slice(0, 10)
      .map((item) => ({ title: String(item.title || item.url).slice(0, 48), url: item.url, favicon: String(item.favicon || '') }));
    if (favorites.length) internal.searchParams.set('favorites', JSON.stringify(favorites));
    const recent = getRecentSites(Number(state.settings.homeRecentCount) || 6);
    internal.searchParams.set('recent', JSON.stringify(recent));
    internal.searchParams.set('backgroundStyle', state.settings.homeBackground || 'mist');
    internal.searchParams.set('backgroundMode', state.settings.homeBackgroundMode || 'preset');
    internal.searchParams.set('backgroundColor', state.settings.homeBackgroundColor || '#171c26');
    internal.searchParams.set('gradientStart', state.settings.homeGradientStart || '#34425f');
    internal.searchParams.set('gradientEnd', state.settings.homeGradientEnd || '#111722');
    internal.searchParams.set('gradientAngle', String(state.settings.homeGradientAngle || 135));
    const mediaName = path.basename(String(state.settings.homeBackgroundMedia || ''));
    if (mediaName && userFolders?.homeBackgrounds) {
      const mediaPath = path.join(userFolders.homeBackgrounds, mediaName);
      if (fs.existsSync(mediaPath) && path.dirname(mediaPath) === userFolders.homeBackgrounds) {
        internal.searchParams.set('backgroundMedia', pathToFileURL(mediaPath).toString());
        internal.searchParams.set('backgroundMediaType', state.settings.homeBackgroundMediaType || 'image');
      }
    }
    internal.searchParams.set('greetingName', String(state.settings.homeGreeting || '').slice(0, 32));
    internal.searchParams.set('showClock', String(state.settings.homeShowClock !== false));
    internal.searchParams.set('showBookmarks', String(state.settings.homeShowBookmarks !== false));
    internal.searchParams.set('showRecent', String(state.settings.homeShowRecent !== false));
    internal.searchParams.set('uiFont', state.settings.uiFont || 'System UI');
    const rewards = rewardSnapshot();
    internal.searchParams.set('credits', String(rewards.credits));
    internal.searchParams.set('level', String(rewards.level));
    internal.searchParams.set('xpProgress', String(rewards.progress));
    internal.searchParams.set('xpText', `${rewards.currentXp}/${rewards.nextLevelXp} XP`);
    internal.searchParams.set('streak', String(rewards.streak));
    if (state.networkTest) internal.searchParams.set('networkTest', JSON.stringify(state.networkTest));
    return internal.toString();
  }
  return url;
}

function refreshOpenNewTabs() {
  // Refresh only Beta Home tabs when settings/bookmarks change. Background
  // tabs remain lazy and are loaded only when selected.
  for (const tab of tabs.values()) {
    if (tab.url !== INTERNAL_NEW_TAB || tab.internalPage) continue;
    tab.hasLoaded = false;
    tab.loading = false;
    if (tab.id === activeTabId) loadTabContents(tab);
  }
  sendTabs();
}

function getActiveTab() {
  return activeTabId ? tabs.get(activeTabId) : null;
}

function updateNavigationState(tab) {
  if (!tab || !tab.view || tab.view.webContents.isDestroyed()) return;
  if (tab.internalPage) {
    tab.canGoBack = tab.internalBackStack.length > 0 || !!tab.returnUrl;
    tab.canGoForward = tab.internalForwardStack.length > 0;
  } else {
    tab.canGoBack = tab.view.webContents.canGoBack();
    tab.canGoForward = tab.internalForwardStack.length > 0 || tab.view.webContents.canGoForward();
  }
  send('page:info', {
    id: tab.id,
    url: tab.url,
    title: tab.title,
    canGoBack: tab.canGoBack,
    canGoForward: tab.canGoForward,
    loading: tab.loading
  });
}

function syncActiveView() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const tab = getActiveTab();
  if (!tab || !tab.view || tab.view.webContents.isDestroyed()) return;

  // WebContentsView is an opaque native surface on Windows, so native order matters.
  // Keep the original stable 1.5.5 native-view model: chromeView is attached
  // once when the window is created; the active page is appended last and is
  // bounded strictly to #web-content. Do not remove/re-add chromeView here —
  // doing that changes native z-order and can cover the entire webpage with
  // the transparent shell surface on Windows.
  if (!mainUiReady && !startupFlowCompleted) return;

  const parent = mainWindow.contentView;
  try {
    // Remove inactive pages and the current page before appending it so the
    // selected renderer is deterministically above the shell.
    for (const candidate of tabs.values()) {
      try { parent.removeChildView(candidate.view); } catch { /* Not attached. */ }
    }

    if (panelOpen || chromeOverlayOpen) {
      const reason = panelOpen ? 'built-in panel' : 'browser overlay';
      appendRuntimeLog(`Active page view detached for ${reason}; browser chrome owns the central surface.`);
      return;
    }

    // Home is a real bundled Chromium document (electron/ui/newtab.html), just
    // like the original stable 1.5.5 implementation. Always attach it in the
    // central viewport. The full-window chrome stays underneath this clipped
    // page view, while modal overlays temporarily detach the page when needed.
    parent.addChildView(tab.view);
    tab.view.setBounds(lastContentBounds);
    appendRuntimeLog(`Active page view attached above browser shell: ${tab.id} (${tab.url}) at ${JSON.stringify(lastContentBounds)}.`);
  } catch (error) {
    appendRuntimeLog(`Could not attach active page view ${tab.id}: ${error.stack || error.message}`);
    console.error('[Beta] Could not attach active page view:', error.message);
  }
}

function applyContentBounds(rect) {
  if (!rect || typeof rect !== 'object' || !mainWindow || mainWindow.isDestroyed()) return;
  const x = Number(rect.x);
  const y = Number(rect.y);
  const width = Number(rect.width);
  const height = Number(rect.height);
  if (![x, y, width, height].every(Number.isFinite) || width < 1 || height < 1) return;
  const windowBounds = mainWindow.getContentBounds();
  const safeX = Math.max(0, Math.min(Math.round(x), Math.max(0, windowBounds.width - 1)));
  const safeY = Math.max(0, Math.min(Math.round(y), Math.max(0, windowBounds.height - 1)));
  lastContentBounds = {
    x: safeX,
    y: safeY,
    width: Math.max(1, Math.min(Math.round(width), Math.max(1, windowBounds.width - safeX))),
    height: Math.max(1, Math.min(Math.round(height), Math.max(1, windowBounds.height - safeY)))
  };
  appendRuntimeLog(`Central webpage viewport bounds updated: ${JSON.stringify(lastContentBounds)}.`);
  if (mainUiReady || startupFlowCompleted) syncActiveView();
}

function recoverContentBoundsFromShell() {
  if (!chromeView || chromeView.webContents.isDestroyed()) return;
  chromeView.webContents.executeJavaScript(`(() => {
    const node = document.getElementById('web-content');
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  })()`, true).then((rect) => {
    if (rect) applyContentBounds(rect);
    else appendRuntimeLog('Startup fallback could not measure #web-content; retained the safe default viewport bounds.');
  }).catch((error) => appendRuntimeLog(`Startup fallback could not recover webpage bounds: ${error.message}`));
}

function addHistoryEntry(tab) {
  if (!tab || !/^https?:\/\//i.test(tab.url)) return;
  state.history.unshift({
    id: crypto.randomUUID(),
    url: tab.url,
    title: tab.title || tab.url,
    favicon: tab.favicon || '',
    visitedAt: new Date().toISOString()
  });
  state.history = state.history.slice(0, 1200);
  notePageVisit(tab.url);
  sendState();
  schedulePersist();
}

function loadOfflineFallback(tab, failedUrl, errorCode, errorDescription) {
  if (!tab || !tabs.has(tab.id) || !tab.view || tab.view.webContents.isDestroyed()) return;
  const safeFailedUrl = /^https?:\/\//i.test(String(failedUrl || '')) ? String(failedUrl).slice(0, 1800) : '';
  tab.failedNavigationUrl = safeFailedUrl;
  tab.url = INTERNAL_OFFLINE;
  tab.title = 'Oops - Connection unavailable';
  tab.loading = true;
  appendRuntimeLog(`Navigation failed (${errorCode}) for ${safeFailedUrl || 'unknown URL'}: ${String(errorDescription || '').slice(0, 240)}`);
  tab.view.webContents.loadURL(resolveInternalUrl(INTERNAL_OFFLINE, safeFailedUrl)).catch((error) => {
    tab.loading = false;
    appendRuntimeLog(`Could not load offline recovery page: ${error.stack || error.message}`);
    toast('The page could not load, and the offline recovery screen also failed.', 'error');
    sendTabs();
  });
  if (activeTabId === tab.id) send('page:info', { id: tab.id, url: INTERNAL_OFFLINE, title: tab.title, canGoBack: tab.view.webContents.canGoBack(), canGoForward: false, loading: true });
  sendTabs();
}

function getVideoControlsConfig() {
  const settings = state?.settings || DEFAULT_SETTINGS;
  return {
    enabled: settings.videoControlsEnabled !== false,
    pipEnabled: settings.videoPipEnabled !== false,
    fullscreenEnabled: settings.videoFullscreenEnabled !== false,
    buttonColor: /^#[0-9a-f]{6}$/i.test(String(settings.videoButtonColor || '')) ? settings.videoButtonColor : '#283449',
    hoverColor: /^#[0-9a-f]{6}$/i.test(String(settings.videoButtonHoverColor || '')) ? settings.videoButtonHoverColor : '#4b6385',
    shape: ['circle', 'rounded', 'square'].includes(settings.videoButtonShape) ? settings.videoButtonShape : 'circle'
  };
}

function installVideoControls(tab) {
  if (!tab?.view || tab.view.webContents.isDestroyed() || tab.internalPage) return;
  const contents = tab.view.webContents;
  const config = JSON.stringify(getVideoControlsConfig());
  const injection = `${PICTURE_IN_PICTURE_OVERLAY_SCRIPT}\n;window.__betaBrowserUpdateVideoControls?.(${config});`;
  const frames = [...new Set(contents.mainFrame?.framesInSubtree || [contents.mainFrame].filter(Boolean))];
  let mainFrameInjected = false;
  for (const frame of frames) {
    try {
      if (frame === contents.mainFrame) mainFrameInjected = true;
      Promise.resolve(frame.executeJavaScript(injection, true))
        .catch((error) => appendRuntimeLog(`Video controls could not be installed in ${String(frame.url || 'frame').slice(0, 180)}: ${error.message}`));
    } catch (error) {
      appendRuntimeLog(`Video frame setup failed: ${error.message}`);
    }
  }
  if (!mainFrameInjected) {
    contents.executeJavaScript(injection, true).catch((error) => appendRuntimeLog(`Main-frame video control fallback failed: ${error.message}`));
  }
}

function refreshVideoControls() {
  for (const tab of tabs.values()) installVideoControls(tab);
}

function enterVideoFullscreen(tab) {
  if (!mainWindow || mainWindow.isDestroyed() || !tab?.view || videoFullscreenTabId === tab.id) return;
  videoFullscreenTabId = tab.id;
  try {
    if (!mainWindow.isFullScreen()) mainWindow.setFullScreen(true);
    const bounds = mainWindow.getContentBounds();
    chromeView?.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    tab.view.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
    appendRuntimeLog(`Video fullscreen entered for tab ${tab.id}; browser chrome hidden.`);
  } catch (error) {
    videoFullscreenTabId = null;
    appendRuntimeLog(`Could not enter video fullscreen: ${error.message}`);
  }
}

function leaveVideoFullscreen(tab) {
  if (!mainWindow || mainWindow.isDestroyed() || (videoFullscreenTabId && tab?.id !== videoFullscreenTabId)) return;
  videoFullscreenTabId = null;
  try {
    if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    const bounds = mainWindow.getContentBounds();
    chromeView?.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
    syncActiveView();
    appendRuntimeLog('Video fullscreen exited; browser chrome restored.');
  } catch (error) {
    appendRuntimeLog(`Could not restore browser chrome after fullscreen: ${error.message}`);
  }
}

function createTab(rawUrl = INTERNAL_NEW_TAB, options = {}) {
  const betaRoute = resolveBetaRoute(rawUrl);
  const legacyHomePanel = options.internalPage === 'home';
  // Before Home became a real new-tab document, some profiles persisted
  // `internalPage: 'home'`. That value is not a panel and must never detach
  // the page view; migrate those tabs to beta://newtab on first restore.
  const url = legacyHomePanel ? INTERNAL_NEW_TAB : (betaRoute?.url || (rawUrl === INTERNAL_NEW_TAB || rawUrl === INTERNAL_OFFLINE ? rawUrl : (normalizeInput(rawUrl) || INTERNAL_NEW_TAB)));
  const requestedInternalPage = !legacyHomePanel && INTERNAL_PANEL_TITLES[options.internalPage] ? options.internalPage : (betaRoute?.type === 'panel' ? betaRoute.panel : null);
  const candidateReturnUrl = String(options.returnUrl || (betaRoute?.type === 'panel' ? INTERNAL_NEW_TAB : url));
  const candidateReturnRoute = resolveBetaRoute(candidateReturnUrl);
  const safeReturnUrl = /^https?:\/\//i.test(candidateReturnUrl) || candidateReturnUrl === INTERNAL_NEW_TAB || candidateReturnUrl === INTERNAL_OFFLINE
    ? candidateReturnUrl
    : (candidateReturnRoute?.type === 'newtab' || candidateReturnRoute?.type === 'offline' ? candidateReturnRoute.url : INTERNAL_NEW_TAB);
  const id = options.id || crypto.randomUUID();
  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'newtab-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
      autoplayPolicy: 'document-user-activation-required',
      safeDialogs: true,
      safeDialogsMessage: 'This site has opened several dialogs. Further dialogs are paused for your safety.'
    }
  });
  const tab = {
    id,
    url,
    title: legacyHomePanel ? 'New Tab' : (options.title || (url === INTERNAL_NEW_TAB ? 'New Tab' : url)),
    favicon: '',
    workspaceId: options.workspaceId || state.activeWorkspaceId,
    pinned: !!options.pinned,
    failedNavigationUrl: /^https?:\/\//i.test(String(options.failedNavigationUrl || '')) ? String(options.failedNavigationUrl).slice(0, 1800) : '',
    internalPage: requestedInternalPage,
    returnUrl: requestedInternalPage ? safeReturnUrl : '',
    returnTitle: requestedInternalPage ? (options.returnTitle || (safeReturnUrl === INTERNAL_NEW_TAB ? 'New Tab' : safeReturnUrl)) : '',
    returnFavicon: requestedInternalPage ? (options.returnFavicon || '') : '',
    internalBackStack: Array.isArray(options.internalBackStack) ? options.internalBackStack.filter((page) => INTERNAL_PANEL_TITLES[page]).slice(-50) : [],
    internalForwardStack: Array.isArray(options.internalForwardStack) ? options.internalForwardStack.filter((page) => INTERNAL_PANEL_TITLES[page]).slice(-50) : [],
    panelFocus: requestedInternalPage && typeof options.panelFocus === 'string' ? options.panelFocus.slice(0, 40) : '',
    loading: false,
    hasLoaded: false,
    canGoBack: false,
    canGoForward: false,
    view
  };
  if (tab.internalPage) {
    tab.url = `beta://${tab.internalPage}`;
    tab.title = INTERNAL_PANEL_TITLES[tab.internalPage];
    const color = INTERNAL_PANEL_COLORS[tab.internalPage] || '#8296b8';
    tab.favicon = pathToFileURL(getAppIconPath()).toString();
  }
  tabs.set(id, tab);

  const contents = view.webContents;
  try { view.setBackgroundColor('#151922'); } catch { /* Theme background is supplied by the page after load. */ }
  try { contents.setBackgroundThrottling(true); } catch { /* Active tab is unthrottled by activateTab. */ }
  const scheduleVideoControls = () => {
    if (!tabs.has(id) || tab.internalPage || !/^https?:\/\//i.test(String(contents.getURL() || ''))) return;
    if (tab.videoControlsTimer) clearTimeout(tab.videoControlsTimer);
    // Several Electron navigation/frame events can fire for one page. Debounce
    // the injection so complex sites (especially YouTube) aren't rescanned repeatedly.
    tab.videoControlsTimer = setTimeout(() => {
      tab.videoControlsTimer = null;
      if (!tabs.has(id) || contents.isDestroyed() || tab.internalPage) return;
      installVideoControls(tab);
    }, 420);
  };
  contents.on('did-frame-finish-load', (_event, isMainFrame) => { if (!isMainFrame) scheduleVideoControls(); });
  contents.on('did-frame-navigate', (_event, _url, _httpResponseCode, _httpStatusText, isMainFrame) => { if (!isMainFrame) scheduleVideoControls(); });
  contents.on('enter-html-full-screen', () => enterVideoFullscreen(tab));
  contents.on('leave-html-full-screen', () => leaveVideoFullscreen(tab));
  contents.setWindowOpenHandler(({ url: targetUrl }) => {
    routeWindowOpen(targetUrl, tab.workspaceId, contents);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, targetUrl) => {
    handlePageNavigationPolicy(event, targetUrl, contents, true, true);
  });
  contents.on('will-redirect', (event, targetUrl, _isInPlace, isMainFrame) => {
    handlePageNavigationPolicy(event, targetUrl, contents, isMainFrame, true);
  });
  contents.on('page-title-updated', (_event, title) => {
    if (tabs.has(id) && !tab.internalPage) {
      tab.title = String(title || tab.url).slice(0, 180);
      sendTabs();
    }
  });
  contents.on('page-favicon-updated', (_event, favicons) => {
    if (tabs.has(id) && !tab.internalPage) {
      tab.favicon = Array.isArray(favicons) && favicons.length ? favicons[0] : '';
      const bookmarkItem = state.bookmarks.find((entry) => entry.url === tab.url);
      if (bookmarkItem && tab.favicon) bookmarkItem.favicon = tab.favicon;
      const historyItem = state.history.find((entry) => entry.url === tab.url);
      if (historyItem && tab.favicon) historyItem.favicon = tab.favicon;
      sendTabs();
      if (bookmarkItem) schedulePersist();
    }
  });
  contents.on('did-start-loading', () => {
    if (tabs.has(id)) {
      tab.loading = !tab.internalPage;
      sendTabs();
      updateNavigationState(tab);
    }
  });
  contents.on('did-stop-loading', () => {
    if (tabs.has(id)) {
      tab.loading = false;
      updateNavigationState(tab);
      sendTabs();
    }
  });
  const onNavigate = (_event, targetUrl, isMainFrame = true) => {
    if (!tabs.has(id) || isMainFrame === false) return;
    if (tab.internalPage) {
      const returnTarget = targetUrl.startsWith('file:') && targetUrl.includes('newtab.html') ? INTERNAL_NEW_TAB
        : targetUrl.startsWith('file:') && targetUrl.includes('offline.html') ? INTERNAL_OFFLINE
        : targetUrl;
      if (/^https?:\/\//i.test(returnTarget) || returnTarget === INTERNAL_NEW_TAB || returnTarget === INTERNAL_OFFLINE) {
        tab.returnUrl = returnTarget;
        tab.returnTitle = returnTarget === INTERNAL_NEW_TAB ? 'New Tab' : (contents.getTitle() || returnTarget);
        tab.returnFavicon = tab.favicon || '';
      }
      updateNavigationState(tab); sendTabs(); schedulePersist(); return;
    }
    if (targetUrl.startsWith('file:') && targetUrl.includes('newtab.html')) tab.url = INTERNAL_NEW_TAB;
    else if (targetUrl.startsWith('file:') && targetUrl.includes('offline.html')) tab.url = INTERNAL_OFFLINE;
    else tab.url = targetUrl;
    if (tab.url !== INTERNAL_OFFLINE) tab.failedNavigationUrl = '';
    tab.title = tab.url === INTERNAL_NEW_TAB ? 'New Tab' : (contents.getTitle() || tab.url);
    updateNavigationState(tab);
    if (tab.url !== INTERNAL_NEW_TAB) addHistoryEntry(tab);
    sendTabs();
    if (activeTabId === id) {
      syncActiveView();
      send('page:info', { id, url: tab.url, title: tab.title, canGoBack: tab.canGoBack, canGoForward: tab.canGoForward, loading: tab.loading });
    }
    schedulePersist();
  };
  contents.on('did-navigate', (_event, targetUrl) => onNavigate(_event, targetUrl, true));
  contents.on('did-navigate-in-page', (event, targetUrl, isMainFrame) => onNavigate(event, targetUrl, isMainFrame));
  contents.on('did-finish-load', () => {
    if (tab.url === INTERNAL_NEW_TAB) {
      tab.loading = false;
      tab.hasLoaded = true;
      appendRuntimeLog(`Beta Home rendered successfully in tab ${id}: ${contents.getURL()}.`);
      if (activeTabId === id) {
        updateNavigationState(tab);
        if (mainUiReady && !panelOpen && !chromeOverlayOpen) syncActiveView();
      }
      sendTabs();
    }
    scheduleVideoControls();
  });
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || tab.url === INTERNAL_OFFLINE) return;
    if (errorCode === -3) {
      appendRuntimeLog(`Navigation was cancelled (${errorCode}) for tab ${id}: ${String(validatedURL || '').slice(0, 400)}.`);
      return;
    }
    appendRuntimeLog(`Tab navigation failed (${errorCode}): ${String(errorDescription || '').slice(0, 220)}; url=${String(validatedURL || '').slice(0, 500)}; tab=${id}.`);
    if (/^https?:\/\//i.test(String(validatedURL || ''))) {
      loadOfflineFallback(tab, validatedURL, errorCode, errorDescription);
      return;
    }
    tab.loading = false;
    toast(`Page could not be loaded (${errorCode}): ${errorDescription}`, 'error');
    sendTabs();
  });
  contents.on('console-message', (_event, details) => {
    if (details.level >= 2 && tab.url === INTERNAL_NEW_TAB) appendRuntimeLog(`Beta Home renderer error (${details.sourceId || 'newtab'}:${details.lineNumber || 0}): ${String(details.message || '').slice(0, 500)}`);
  });
  contents.on('render-process-gone', (_event, details) => {
    tab.loading = false;
    toast(`A page stopped unexpectedly (${details.reason}). Reload the tab to try again.`, 'error');
    sendTabs();
  });
  contents.on('before-input-event', (event, input) => handleBrowserShortcut(event, input));
  contents.on('context-menu', (_event, params) => {
    const template = [];
    if (params.linkURL) template.push({ label: 'Open link in new tab', click: () => createTab(params.linkURL, { workspaceId: tab.workspaceId }) });
    if (params.hasImageContents && params.srcURL) template.push({ label: 'Open image in new tab', click: () => createTab(params.srcURL, { workspaceId: tab.workspaceId }) });
    if (params.mediaType === 'video') {
      template.push({ label: 'Pop video out (Picture in Picture)', click: () => {
        const x = Math.max(0, Math.round(params.x || 0));
        const y = Math.max(0, Math.round(params.y || 0));
        contents.executeJavaScript(`(() => { const el = document.elementFromPoint(${x}, ${y}); const video = el instanceof HTMLVideoElement ? el : el?.closest?.('video'); if (!video || !video.requestPictureInPicture || video.disablePictureInPicture) return false; return video.requestPictureInPicture().then(() => true).catch(() => false); })()`, true).catch((error) => appendRuntimeLog(`Context-menu Picture-in-Picture failed: ${error.message}`));
      } });
    }
    if (params.selectionText) template.push({ label: 'Search selection', click: () => createTab(params.selectionText, { workspaceId: tab.workspaceId }) });
    template.push({ type: 'separator' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }, { label: 'Inspect page', click: () => contents.openDevTools({ mode: 'detach' }) });
    Menu.buildFromTemplate(template).popup({ window: mainWindow });
  });

  // Defer background/restored tabs until the user activates them. This avoids
  // starting dozens of Chromium navigations simultaneously during startup.
  if (options.activate !== false) activateTab(id);
  sendTabs();
  return tab;
}

function loadTabContents(tab) {
  if (!tab || tab.hasLoaded || !tab.view || tab.view.webContents.isDestroyed()) return false;
  tab.hasLoaded = true;
  const contentUrl = tab.internalPage ? (tab.returnUrl || INTERNAL_NEW_TAB) : tab.url;
  const resolved = contentUrl === INTERNAL_OFFLINE
    ? resolveInternalUrl(contentUrl, tab.failedNavigationUrl)
    : resolveInternalUrl(contentUrl);
  tab.loading = true;
  tab.view.webContents.loadURL(resolved).catch(async (error) => {
    appendRuntimeLog(`Deferred tab navigation failed (${tab.id}, ${contentUrl}): ${error.stack || error.message}`);
    if (contentUrl === INTERNAL_NEW_TAB && tabs.has(tab.id) && !tab.view.webContents.isDestroyed()) {
      try {
        // Fallback to the original bundled homepage document without optional
        // query parameters. This keeps local search and the home page usable
        // even if a malformed setting or unusually long URL broke resolution.
        const fallbackPath = path.join(__dirname, 'ui', 'newtab.html');
        appendRuntimeLog(`Retrying Beta Home from the bundled file without optional query parameters: ${fallbackPath}`);
        await tab.view.webContents.loadFile(fallbackPath, { query: { engine: 'google' } });
        tab.hasLoaded = true;
        return;
      } catch (fallbackError) {
        appendRuntimeLog(`Bundled Beta Home fallback also failed: ${fallbackError.stack || fallbackError.message}`);
      }
    }
    tab.hasLoaded = false;
    tab.loading = false;
    toast(`Navigation failed: ${error.message}`, 'error');
    sendTabs();
  });
  return true;
}

function activateTab(id) {
  if (!tabs.has(id)) return false;
  const previous = getActiveTab();
  if (previous && previous.id !== id) {
    try { previous.view.webContents.setBackgroundThrottling(true); } catch { /* tab may be closing */ }
    if (mainWindow && !mainWindow.isDestroyed()) {
      try { mainWindow.contentView.removeChildView(previous.view); } catch { /* detached */ }
    }
  }
  activeTabId = id;
  const tab = getActiveTab();
  try { tab.view.webContents.setBackgroundThrottling(false); } catch { /* older Electron builds may not expose this setter */ }
  loadTabContents(tab);
  panelOpen = !!tab.internalPage;
  if (tab.internalPage) {
    send('app:open-panel', { panel: tab.internalPage, focus: tab.panelFocus || null });
    tab.panelFocus = '';
  } else send('app:close-panel', {});
  // Activating a tab from another workspace must switch the workspace too.
  state.activeWorkspaceId = tab.workspaceId;
  syncActiveView();
  updateNavigationState(tab);
  sendTabs();
  sendState();
  return true;
}

function closeTab(id) {
  if (videoFullscreenTabId === id) leaveVideoFullscreen({ id });
  const tab = tabs.get(id);
  if (!tab) return false;
  const ids = [...tabs.keys()];
  const index = ids.indexOf(id);
  let replacementId = null;
  if (activeTabId === id && ids.length === 1) {
    const replacement = createTab(INTERNAL_NEW_TAB, { activate: false, workspaceId: tab.workspaceId });
    replacementId = replacement.id;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.contentView.removeChildView(tab.view); } catch { /* detached */ }
  }
  tabs.delete(id);
  if (tab.videoControlsTimer) clearTimeout(tab.videoControlsTimer);
  try { tab.view.webContents.destroy(); } catch { /* already destroyed */ }
  if (activeTabId === id) {
    const remaining = [...tabs.values()];
    const sameWorkspace = remaining.filter((item) => item.workspaceId === tab.workspaceId);
    const candidates = sameWorkspace.length ? sameWorkspace : remaining;
    const nextTab = replacementId ? tabs.get(replacementId) : (candidates[Math.max(0, Math.min(index, candidates.length - 1))] || candidates[0]);
    const nextId = replacementId || nextTab?.id;
    activeTabId = null;
    activateTab(nextId);
  } else {
    sendTabs();
  }
  schedulePersist();
  return true;
}

function reorderTabs(ids) {
  if (!Array.isArray(ids)) return;
  const ordered = [];
  for (const id of ids) if (tabs.has(id) && !ordered.includes(id)) ordered.push(id);
  for (const id of tabs.keys()) if (!ordered.includes(id)) ordered.push(id);
  const next = new Map();
  for (const id of ordered) next.set(id, tabs.get(id));
  tabs.clear();
  for (const [id, tab] of next) tabs.set(id, tab);
  sendTabs();
}

function navigateActive(value) {
  const tab = getActiveTab();
  if (!tab) return false;
  const target = normalizeInput(value);
  if (!target) {
    toast('That address format is blocked. Use a normal http or https address.', 'error');
    return false;
  }
  const betaRoute = resolveBetaRoute(value) || resolveBetaRoute(target);
  if (betaRoute && ['panel', 'newtab', 'offline'].includes(betaRoute.type)) {
    openBetaPage(betaRoute.url, { workspaceId: state.activeWorkspaceId });
    return true;
  }
  const shouldRecordSearch = isSearchQuery(value);
  tab.internalPage = null; tab.returnUrl = ''; tab.returnTitle = ''; tab.returnFavicon = ''; tab.internalBackStack = []; tab.internalForwardStack = [];
  if (panelOpen) { panelOpen = false; send('app:close-panel', {}); syncActiveView(); }
  tab.url = target;
  tab.hasLoaded = true;
  tab.failedNavigationUrl = '';
  tab.title = target === INTERNAL_NEW_TAB ? 'New Tab' : target === INTERNAL_OFFLINE ? 'Offline games' : target;
  tab.loading = true;
  // recordSearch refreshes open Home tabs. Change this tab's URL first so the
  // Home refresh cannot race the Google navigation and replace it with newtab.html.
  if (shouldRecordSearch) recordSearch(value);
  const resolved = target === INTERNAL_OFFLINE ? resolveInternalUrl(target, tab.failedNavigationUrl) : resolveInternalUrl(target);
  tab.view.webContents.loadURL(resolved).catch((error) => toast(`Could not navigate: ${error.message}`, 'error'));
  sendTabs();
  return true;
}

function handleBrowserShortcut(event, input) {
  const key = String(input.key || '').toLowerCase();
  const isRightShift = input.code === 'ShiftRight' || input.keyCode === 'ShiftRight';
  if (input.type === 'keyDown' && isRightShift && !input.isAutoRepeat) {
    clearTimeout(commandHoldTimer);
    commandHoldTimer = setTimeout(() => { commandHoldTimer = null; send('app:command-bar', {}); }, 2000);
  } else if (input.type === 'keyUp' && isRightShift) {
    clearTimeout(commandHoldTimer); commandHoldTimer = null;
  }
  if (input.type !== 'keyDown' || !input.control) return;
  if (key === 't') { event.preventDefault(); createTab(INTERNAL_NEW_TAB); }
  else if (key === 'w') { event.preventDefault(); closeTab(activeTabId); }
  else if (key === 'l') { event.preventDefault(); send('app:focus-address', {}); }
  else if (key === 'r') { event.preventDefault(); const tab = getActiveTab(); if (tab) tab.view.webContents.reload(); }
  else if (key === 'f') { event.preventDefault(); send('app:focus-find', {}); }
  else if (key === 'j') { event.preventDefault(); openBetaPage('beta://downloads'); }
  else if (key === 'tab') {
    event.preventDefault();
    const ids = [...tabs.keys()];
    if (ids.length > 1) {
      const index = ids.indexOf(activeTabId);
      activateTab(ids[(index + (input.shift ? -1 : 1) + ids.length) % ids.length]);
    }
  }
}

function isChromeSender(event) {
  return !!chromeView && event.sender === chromeView.webContents;
}

function setInternalPanelIdentity(tab, panel) {
  if (!tab || !INTERNAL_PANEL_TITLES[panel]) return false;
  if (!tab.internalPage && !tab.returnUrl) {
    tab.returnUrl = tab.url;
    tab.returnTitle = tab.title;
    tab.returnFavicon = tab.favicon || '';
  }
  tab.internalPage = panel;
  tab.url = `beta://${panel}`;
  tab.title = INTERNAL_PANEL_TITLES[panel];
  const color = INTERNAL_PANEL_COLORS[panel] || '#8296b8';
  tab.favicon = pathToFileURL(getAppIconPath()).toString();
  panelOpen = true;
  sendTabs(); updateNavigationState(tab); schedulePersist();
  return true;
}

function openBetaPage(rawUrl, options = {}) {
  const route = resolveBetaRoute(rawUrl);
  if (!route || !['panel', 'newtab', 'offline'].includes(route.type)) return null;

  // Built-in pages are rendered in the browser chrome over the selected tab.
  // They never create or reserve a separate browser tab.
  let tab = getActiveTab();
  if (!tab) tab = createTab(INTERNAL_NEW_TAB, { activate: false });

  if (state.workspaces.some((item) => item.id === options.workspaceId)) {
    tab.workspaceId = options.workspaceId;
  }
  tab.panelFocus = typeof options.panelFocus === 'string' ? options.panelFocus.slice(0, 40) : '';

  if (route.type === 'panel') {
    if (tab.internalPage && tab.internalPage !== route.panel) {
      tab.internalBackStack.push(tab.internalPage);
      if (tab.internalBackStack.length > 50) tab.internalBackStack.shift();
      tab.internalForwardStack = [];
    }
    setInternalPanelIdentity(tab, route.panel);
    if (activeTabId !== tab.id) activateTab(tab.id);
    else {
      panelOpen = true;
      syncActiveView();
      updateNavigationState(tab);
      sendTabs();
    }
    return tab.id;
  }

  // Home and Offline navigate the current tab. Home is loaded from the bundled
  // newtab.html document in the same native Chromium view as regular websites.
  tab.internalPage = null;
  tab.returnUrl = '';
  tab.returnTitle = '';
  tab.returnFavicon = '';
  tab.internalBackStack = [];
  tab.internalForwardStack = [];
  tab.url = route.url;
  tab.title = route.type === 'offline' ? 'Offline games' : 'New Tab';
  tab.favicon = '';
  tab.failedNavigationUrl = '';
  tab.loading = route.type === 'offline';
  tab.hasLoaded = route.type === 'offline';
  panelOpen = false;
  if (activeTabId === tab.id) send('app:close-panel', {});
  if (route.type === 'offline') {
    const resolved = resolveInternalUrl(INTERNAL_OFFLINE);
    tab.view.webContents.loadURL(resolved).catch((error) => {
      tab.hasLoaded = false;
      tab.loading = false;
      appendRuntimeLog(`Could not load ${route.url} in current tab: ${error.stack || error.message}`);
      toast(`Could not open ${route.url}: ${error.message}`, 'error');
      sendTabs();
    });
  } else {
    // Beta Home uses the same isolated tab view as websites. This guarantees
    // its local file page and preload bridge paint consistently on Windows.
    tab.hasLoaded = false;
    tab.loading = false;
    if (activeTabId === tab.id) loadTabContents(tab);
  }
  if (activeTabId !== tab.id) activateTab(tab.id);
  else syncActiveView();
  sendTabs();
  schedulePersist();
  return tab.id;
}


function isDefaultBrowser() {
  try { return app.isDefaultProtocolClient('http') && app.isDefaultProtocolClient('https'); }
  catch { return false; }
}

function registerDefaultBrowser() {
  if (process.platform !== 'win32') return { ok: false, message: 'Default-browser registration is currently supported by the Windows build.' };
  if (!app.isPackaged) return { ok: false, message: 'Install the signed/packaged Veyro Setup build before registering it as your default browser.' };
  try {
    const httpRegistered = app.setAsDefaultProtocolClient('http');
    const httpsRegistered = app.setAsDefaultProtocolClient('https');
    const verified = isDefaultBrowser();
    if (verified) {
      toast('Veyro is now registered as your default browser.', 'success');
      return { ok: true, verified: true, httpRegistered, httpsRegistered };
    }
    return {
      ok: false,
      registered: !!(httpRegistered && httpsRegistered),
      needsWindowsSettings: true,
      message: 'Windows registered the browser handler, but it may still require you to choose Veyro under Settings > Apps > Default apps.'
    };
  } catch (error) {
    appendRuntimeLog(`Default-browser registration failed: ${error.stack || error.message}`);
    return { ok: false, message: `Could not register Veyro: ${error.message}` };
  }
}

async function promptToSetDefaultBrowser() {
  if (defaultBrowserPromptRunning || !state || !app.isPackaged || process.platform !== 'win32') return;
  if (state.defaultBrowserPromptShown || isDefaultBrowser()) return;
  defaultBrowserPromptRunning = true;
  state.defaultBrowserPromptShown = true;
  persistNow();
  try {
    const response = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: 'Make Veyro your default browser?',
      message: 'Would you like web links to open in Veyro by default?',
      detail: 'You can change this later in Settings. Windows may ask you to confirm the default-app choice.',
      buttons: ['Make default', 'Not now'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    if (response.response !== 0) return;
    const result = registerDefaultBrowser();
    if (result.ok) return;
    const next = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Finish setting your default browser',
      message: result.message || 'Choose Veyro in Windows Default apps to finish.',
      buttons: ['Open Windows Settings', 'Later'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    if (next.response === 0) await shell.openExternal('ms-settings:defaultapps');
  } catch (error) {
    appendRuntimeLog(`Default-browser first-run prompt failed: ${error.stack || error.message}`);
  } finally { defaultBrowserPromptRunning = false; }
}

function openIncomingWebUrl(rawUrl) {
  const url = extractHttpUrl([rawUrl]);
  if (!url) return false;
  if (!state || !mainWindow || mainWindow.isDestroyed()) { pendingStartupUrl = url; return true; }

  // Accept incoming links during the in-window loading phase; the browser
  // window remains a normal movable/minimizable window while its UI initializes.
  createTab(url, { workspaceId: state.activeWorkspaceId });
  if (!startupFlowCompleted) {
    secondInstancePending = true;
    return true;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  return true;
}

function getMaintenanceConfig() {
  const configPath = path.join(app.getAppPath(), 'update-config.json');
  const config = safeJsonRead(configPath, {});
  return {
    statusUrl: String(config.maintenanceStatusUrl || '').trim(),
    adminUrl: String(config.maintenanceAdminUrl || '').trim()
  };
}

function getMaintenanceViewState() {
  const localEnabled = state?.maintenance?.localEnabled === true;
  const remoteEnabled = remoteMaintenanceState?.enabled === true;
  return {
    active: localEnabled || remoteEnabled,
    localEnabled,
    remoteEnabled,
    remoteConfigured: remoteMaintenanceState?.configured === true,
    remoteReachable: remoteMaintenanceState?.reachable === true,
    message: localEnabled ? (state?.maintenance?.message || 'Veyro is temporarily unavailable for maintenance. Please come back later.') : (remoteMaintenanceState?.message || 'Veyro can\'t be opened due to maintenance. Please come back later.')
  };
}

async function refreshRemoteMaintenance() {
  const config = getMaintenanceConfig();
  remoteMaintenanceState = await fetchMaintenanceStatus(config.statusUrl, 2200);
  return remoteMaintenanceState;
}

function createMaintenanceWindow() {
  if (maintenanceWindow && !maintenanceWindow.isDestroyed()) {
    maintenanceWindow.webContents.send('maintenance:status', getMaintenanceViewState());
    maintenanceWindow.show();
    maintenanceWindow.focus();
    return maintenanceWindow;
  }
  maintenanceWindow = new BrowserWindow({
    width: 620, height: 500, minWidth: 560, minHeight: 460,
    center: true, resizable: true, show: false,
    title: 'Veyro - Maintenance',
    icon: getAppIconPath(), backgroundColor: '#101722',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'maintenance-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  maintenanceWindow.setMenuBarVisibility(false);
  maintenanceWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  maintenanceWindow.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('file:')) event.preventDefault(); });
  maintenanceWindow.once('ready-to-show', () => {
    if (maintenanceWindow && !maintenanceWindow.isDestroyed()) {
      maintenanceWindow.webContents.send('maintenance:status', getMaintenanceViewState());
      maintenanceWindow.show();
      maintenanceWindow.focus();
    }
  });
  maintenanceWindow.on('closed', () => {
    maintenanceWindow = null;
    if (maintenanceMode && mainWindow && !mainWindow.isDestroyed()) app.quit();
  });
  maintenanceWindow.loadFile(path.join(__dirname, 'ui', 'maintenance.html')).catch((error) => {
    appendRuntimeLog(`Could not load maintenance page: ${error.stack || error.message}`);
    if (maintenanceWindow && !maintenanceWindow.isDestroyed()) maintenanceWindow.close();
  });
  return maintenanceWindow;
}

function activateMaintenanceMode() {
  maintenanceMode = true;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
  if (accountPopoverWindow && !accountPopoverWindow.isDestroyed()) accountPopoverWindow.hide();
  createMaintenanceWindow();
  appendRuntimeLog('Browser access restricted by maintenance mode.');
}

function deactivateMaintenanceMode() {
  if (state?.maintenance?.localEnabled || remoteMaintenanceState?.enabled) return false;
  maintenanceMode = false;
  if (maintenanceWindow && !maintenanceWindow.isDestroyed()) maintenanceWindow.close();
  maintenanceWindow = null;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
  }
  appendRuntimeLog('Maintenance mode ended; browser window restored.');
  return true;
}

function startMaintenancePolling() {
  if (maintenancePollTimer) clearInterval(maintenancePollTimer);
  const config = getMaintenanceConfig();
  if (!config.statusUrl) return;
  maintenancePollTimer = setInterval(async () => {
    const previous = remoteMaintenanceState.enabled === true;
    await refreshRemoteMaintenance();
    const next = remoteMaintenanceState.enabled === true;
    if (next && !maintenanceMode) activateMaintenanceMode();
    else if (!next && previous && !state?.maintenance?.localEnabled) deactivateMaintenanceMode();
    if (maintenanceWindow && !maintenanceWindow.isDestroyed()) maintenanceWindow.webContents.send('maintenance:status', getMaintenanceViewState());
  }, 60_000);
  maintenancePollTimer.unref?.();
}

function verifyAdminCode(suppliedCode) {
  const supplied = Buffer.from(String(suppliedCode || ''), 'utf8');
  const expected = Buffer.from(ADMIN_ACCESS_CODE, 'utf8');
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function registerIpc() {
  ipcMain.on('page:forward-input', (event, rawInput) => {
    if (!isChromeSender(event) || !rawInput || typeof rawInput !== 'object') return;
    if (panelOpen || videoFullscreenTabId) return;
    const tab = getActiveTab();
    if (!tab?.view?.webContents || tab.view.webContents.isDestroyed()) return;
    const type = String(rawInput.type || '');
    if (!['mouseMove', 'mouseDown', 'mouseUp', 'mouseWheel', 'mouseLeave'].includes(type)) return;
    const x = Number(rawInput.x), y = Number(rawInput.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // Clamp captured pointer releases to the page edge so a drag ending outside
    // the transparent viewport cannot leave a mouse button stuck down.
    const safeX = Math.max(0, Math.min(Math.round(x), Math.max(0, lastContentBounds.width - 1)));
    const safeY = Math.max(0, Math.min(Math.round(y), Math.max(0, lastContentBounds.height - 1)));
    const allowedModifiers = new Set(['shift', 'control', 'alt', 'meta', 'leftButtonDown', 'middleButtonDown', 'rightButtonDown']);
    const modifiers = Array.isArray(rawInput.modifiers) ? rawInput.modifiers.filter((item) => allowedModifiers.has(item)) : [];
    const input = { type, x: safeX, y: safeY, modifiers };
    if (type === 'mouseDown' || type === 'mouseUp') {
      const button = String(rawInput.button || 'left');
      if (!['left', 'middle', 'right'].includes(button)) return;
      input.button = button;
      input.clickCount = Math.max(1, Math.min(3, Math.floor(Number(rawInput.clickCount) || 1)));
    }
    if (type === 'mouseWheel') {
      input.deltaX = Math.max(-2400, Math.min(2400, Number(rawInput.deltaX) || 0));
      input.deltaY = Math.max(-2400, Math.min(2400, Number(rawInput.deltaY) || 0));
    }
    try {
      if (type === 'mouseDown' || type === 'mouseMove') tab.view.webContents.focus();
      tab.view.webContents.sendInputEvent(input);
    } catch (error) {
      appendRuntimeLog(`Could not forward browser-page input (${type}): ${error.message}`);
    }
  });
  ipcMain.on('account:popover-open', (event, rect) => {
    if (isChromeSender(event)) showAccountPopover(rect);
  });
  ipcMain.on('account:popover-hide', (event) => {
    if (isChromeSender(event)) hideAccountPopover();
  });
  ipcMain.on('account:popover-hover', (event, inside) => {
    if (!accountPopoverWindow || accountPopoverWindow.isDestroyed() || event.sender !== accountPopoverWindow.webContents) return;
    if (inside) {
      if (accountPopoverHideTimer) clearTimeout(accountPopoverHideTimer);
      accountPopoverHideTimer = null;
      accountPopoverWantsVisible = true;
    } else hideAccountPopoverSoon();
  });
  ipcMain.on('account:popover-open-profile', (event) => {
    if (!accountPopoverWindow || accountPopoverWindow.isDestroyed() || event.sender !== accountPopoverWindow.webContents) return;
    accountPopoverWantsVisible = false;
    if (accountPopoverHideTimer) clearTimeout(accountPopoverHideTimer);
    accountPopoverHideTimer = null;
    accountPopoverWindow.hide();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.focus();
    send('app:open-panel', { panel: 'profile' });
  });
  ipcMain.on('app:ui-ready', (event) => {
    if (!isChromeSender(event)) return;
    mainUiReady = true;
    appendRuntimeLog(`Browser renderer signaled UI-ready. Active tab: ${activeTabId || 'none'}; content bounds: ${JSON.stringify(lastContentBounds)}.`);
    syncActiveView();
    finishStartupLoading('ready');
  });
  ipcMain.handle('app:startup-skip', (event) => {
    if (!isChromeSender(event)) return false;
    mainUiReady = true;
    chromeOverlayOpen = false;
    syncActiveView();
    finishStartupLoading('manual-skip');
    return true;
  });
  ipcMain.handle('app:startup-retry', (event) => {
    if (!isChromeSender(event) || !chromeView || chromeView.webContents.isDestroyed() || maintenanceMode) return false;
    if (startupTimeout) clearTimeout(startupTimeout);
    startupFlowCompleted = false;
    mainUiReady = false;
    startupTimeout = setTimeout(() => finishStartupLoading('timeout'), STARTUP_LOADING_MAX_MS);
    startupTimeout.unref?.();
    chromeView.webContents.reloadIgnoringCache();
    appendRuntimeLog('Startup recovery requested from the loading overlay.');
    return true;
  });
  ipcMain.handle('maintenance:get-status', (event) => event.sender === maintenanceWindow?.webContents ? getMaintenanceViewState() : null);
  ipcMain.handle('maintenance:refresh', async (event) => {
    if (event.sender !== maintenanceWindow?.webContents) return { active: true, message: 'Not authorized.' };
    await refreshRemoteMaintenance();
    const status = getMaintenanceViewState();
    if (!status.active) {
      deactivateMaintenanceMode();
      app.relaunch();
      setTimeout(() => app.exit(0), 250);
    } else if (maintenanceWindow && !maintenanceWindow.isDestroyed()) {
      maintenanceWindow.webContents.send('maintenance:status', status);
    }
    return status;
  });
  ipcMain.handle('maintenance:disable-local', (event, code) => {
    if (event.sender !== maintenanceWindow?.webContents) return { ok: false, message: 'Not authorized.' };
    if (!state?.maintenance?.localEnabled) return { ok: false, message: 'Local maintenance is not enabled.' };
    if (!verifyAdminCode(code)) return { ok: false, message: 'Admin access code was not accepted.' };
    state.maintenance.localEnabled = false;
    persistNow();
    if (!remoteMaintenanceState.enabled) {
      deactivateMaintenanceMode();
      app.relaunch();
      setTimeout(() => app.exit(0), 250);
    }
    return { ok: true };
  });
  ipcMain.handle('maintenance:disable-global', async (event, token) => {
    if (event.sender !== maintenanceWindow?.webContents) return { ok: false, message: 'Not authorized.' };
    const config = getMaintenanceConfig();
    const result = await setMaintenanceStatus(config.adminUrl || config.statusUrl, token, false, 'Maintenance has ended. Veyro is available again.');
    if (!result.ok) return result;
    remoteMaintenanceState = { configured: true, reachable: true, ...result.status };
    if (!state?.maintenance?.localEnabled) {
      deactivateMaintenanceMode();
      app.relaunch();
      setTimeout(() => app.exit(0), 250);
    }
    return { ok: true, status: getMaintenanceViewState() };
  });
  ipcMain.handle('maintenance:close', (event) => {
    if (event.sender !== maintenanceWindow?.webContents) return false;
    app.quit();
    return true;
  });
  ipcMain.handle('maintenance:restart', (event) => {
    if (event.sender !== maintenanceWindow?.webContents) return false;
    app.relaunch();
    setTimeout(() => app.exit(0), 250);
    return true;
  });

  ipcMain.handle('app:set-default-browser', (event) => isChromeSender(event) ? registerDefaultBrowser() : { ok: false, message: 'Not authorized.' });
  ipcMain.handle('account:save-local-profile', (event, rawProfile) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const displayName = String(rawProfile?.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const email = String(rawProfile?.email || '').trim().toLowerCase().slice(0, 254);
    if (displayName.length < 2) return { ok: false, message: 'Enter a display name with at least two characters.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
    const previous = state.betaAccount || {};
    const isFirstProfile = !previous.id;
    const description = String(rawProfile?.description === undefined ? (previous.description || '') : rawProfile.description).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 280);
    const suppliedAvatar = rawProfile?.avatarDataUrl;
    const avatarDataUrl = suppliedAvatar === undefined || suppliedAvatar === null
      ? (rawProfile?.removeAvatar ? '' : normalizeAvatarDataUrl(previous.avatarDataUrl))
      : normalizeAvatarDataUrl(suppliedAvatar);
    if (suppliedAvatar && !avatarDataUrl) return { ok: false, message: 'Choose a PNG, JPEG or WebP profile picture smaller than 1 MB.' };
    state.betaAccount = {
      id: previous.id || crypto.randomUUID(),
      displayName,
      email,
      description,
      createdAt: previous.createdAt || new Date().toISOString(),
      avatarColor: /^#[0-9a-f]{6}$/i.test(String(rawProfile?.avatarColor || previous.avatarColor || '')) ? String(rawProfile?.avatarColor || previous.avatarColor) : '#7d9bc9',
      avatarDataUrl
    };
    if (isFirstProfile) {
      state.rewards.credits = (Number(state.rewards.credits) || 0) + BETA_ACCOUNT_WELCOME_CREDITS;
      addCreditLedger(BETA_ACCOUNT_WELCOME_CREDITS, 'Veyro Account welcome credits');
    }
    persistNow();
    sendState();
    return { ok: true, betaAccount: state.betaAccount, welcomeCredits: isFirstProfile ? BETA_ACCOUNT_WELCOME_CREDITS : 0 };
  });
  ipcMain.handle('app:get-state', (event) => isChromeSender(event) ? snapshot() : null);
  ipcMain.handle('updates:dismiss-welcome', (event) => {
    if (!isChromeSender(event) || !state.pendingUpdateNotice) return false;
    state.pendingUpdateNotice = null;
    state.lastSeenAppVersion = app.getVersion();
    persistNow();
    sendState();
    return true;
  });
  ipcMain.handle('app:version', (event) => isChromeSender(event) ? app.getVersion() : null);
  ipcMain.handle('admin:verify', (event, suppliedCode) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const now = Date.now();
    if (now < adminLockedUntil) {
      const seconds = Math.max(1, Math.ceil((adminLockedUntil - now) / 1000));
      return { ok: false, message: `Too many attempts. Try again in ${seconds} seconds.` };
    }
    const supplied = Buffer.from(String(suppliedCode || ''), 'utf8');
    const expected = Buffer.from(ADMIN_ACCESS_CODE, 'utf8');
    const valid = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
    if (!valid) {
      adminFailedAttempts += 1;
      if (adminFailedAttempts >= 5) {
        adminFailedAttempts = 0;
        adminLockedUntil = now + 30_000;
        return { ok: false, message: 'Too many attempts. Admin access is locked for 30 seconds.' };
      }
      return { ok: false, message: 'Access code was not accepted.' };
    }
    adminFailedAttempts = 0;
    adminLockedUntil = 0;
    adminUnlocked = true;
    return { ok: true };
  });
  ipcMain.handle('admin:get-info', (event) => {
    if (!isChromeSender(event) || !adminUnlocked) return null;
    return {
      version: app.getVersion(),
      electron: process.versions.electron || 'Unknown',
      chromium: process.versions.chrome || 'Unknown',
      node: process.versions.node || 'Unknown',
      platform: process.platform,
      arch: process.arch,
      openTabs: tabs.size,
      bookmarks: state.bookmarks.length,
      extensions: state.extensions.length,
      credits: state.rewards.credits,
      profilePath: userFolders.root,
      maintenance: { ...getMaintenanceViewState(), statusUrlConfigured: !!getMaintenanceConfig().statusUrl, adminUrlConfigured: !!getMaintenanceConfig().adminUrl }
    };
  });
  ipcMain.handle('admin:lock', (event) => {
    if (!isChromeSender(event)) return false;
    adminUnlocked = false;
    return true;
  });
  ipcMain.handle('admin:action', async (event, rawAction) => {
    if (!isChromeSender(event) || !adminUnlocked) return { ok: false, message: 'Unlock the admin dashboard first.' };
    const action = String(rawAction || '');
    try {
      if (action === 'open-profile') {
        const error = await shell.openPath(userFolders.root);
        return error ? { ok: false, message: error } : { ok: true };
      }
      if (action === 'open-logs') {
        const error = await shell.openPath(userFolders.logs);
        return error ? { ok: false, message: error } : { ok: true };
      }
      if (action === 'clear-cache') {
        await browserSession.clearCache();
        return { ok: true };
      }
      if (action === 'clear-history') {
        state.history = [];
      } else if (action === 'clear-update-logs') {
        state.updateLogs = [];
        safeJsonWrite(updateLogFile, state.updateLogs);
      } else if (action === 'reset-settings') {
        state.settings = { ...DEFAULT_SETTINGS };
        refreshOpenNewTabs();
      } else {
        return { ok: false, message: 'Unknown admin action.' };
      }
      sendState();
      schedulePersist();
      return { ok: true, settings: state.settings, info: {
        version: app.getVersion(), electron: process.versions.electron || 'Unknown',
        chromium: process.versions.chrome || 'Unknown', node: process.versions.node || 'Unknown',
        platform: process.platform, arch: process.arch, openTabs: tabs.size,
        bookmarks: state.bookmarks.length, extensions: state.extensions.length, credits: state.rewards.credits, profilePath: userFolders.root
      } };
    } catch (error) {
      return { ok: false, message: error.message };
    }
  });
  ipcMain.handle('admin:maintenance-local', (event, rawEnabled) => {
    if (!isChromeSender(event) || !adminUnlocked) return { ok: false, message: 'Unlock the admin dashboard first.' };
    state.maintenance.localEnabled = rawEnabled === true;
    persistNow();
    if (state.maintenance.localEnabled) activateMaintenanceMode();
    else if (!remoteMaintenanceState.enabled) deactivateMaintenanceMode();
    return { ok: true, localEnabled: state.maintenance.localEnabled, message: state.maintenance.localEnabled ? 'Maintenance is now enabled on this PC.' : 'Local maintenance has been disabled.' };
  });
  ipcMain.handle('admin:maintenance-global', async (event, payload) => {
    if (!isChromeSender(event) || !adminUnlocked) return { ok: false, message: 'Unlock the admin dashboard first.' };
    const config = getMaintenanceConfig();
    const result = await setMaintenanceStatus(config.adminUrl || config.statusUrl, payload?.token, payload?.enabled === true, payload?.message || 'Veyro can\'t be opened due to maintenance. Please come back later.');
    if (!result.ok) return result;
    remoteMaintenanceState = { configured: true, reachable: true, ...result.status };
    if (remoteMaintenanceState.enabled) activateMaintenanceMode();
    else if (!state?.maintenance?.localEnabled) deactivateMaintenanceMode();
    return { ok: true, status: getMaintenanceViewState() };
  });
  ipcMain.handle('admin:add-test-credits', (event, rawAmount) => {
    if (!isChromeSender(event) || !adminUnlocked) return { ok: false, message: 'Unlock the admin dashboard first.' };
    const amount = Number(rawAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
      return { ok: false, message: 'Enter a whole number from 1 to 50,000.' };
    }
    state.rewards.credits = Math.max(0, Number(state.rewards.credits) || 0) + amount;
    addCreditLedger(amount, 'Admin test credit grant');
    persistNow();
    sendState();
    return {
      ok: true,
      amount,
      rewards: rewardSnapshot(),
      info: {
        version: app.getVersion(), electron: process.versions.electron || 'Unknown',
        chromium: process.versions.chrome || 'Unknown', node: process.versions.node || 'Unknown',
        platform: process.platform, arch: process.arch, openTabs: tabs.size,
        bookmarks: state.bookmarks.length, extensions: state.extensions.length,
        profilePath: userFolders.root, credits: state.rewards.credits
      }
    };
  });
  ipcMain.handle('newtab:open-rewards', (event) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || !event.sender.getURL().includes('newtab.html')) return false;
    openBetaPage('beta://rewards', { workspaceId: tab.workspaceId });
    return true;
  });
  ipcMain.handle('newtab:open-speed-test', (event) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || !event.sender.getURL().includes('newtab.html')) return false;
    openBetaPage('beta://tools', { workspaceId: tab.workspaceId, panelFocus: 'speed-test' });
    return true;
  });
  ipcMain.handle('newtab:open-appearance', (event) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || !event.sender.getURL().includes('newtab.html')) return false;
    openBetaPage('beta://settings', { workspaceId: tab.workspaceId, panelFocus: 'home-appearance' });
    return true;
  });
  ipcMain.handle('home:choose-background', async (event, kind) => {
    if (!isChromeSender(event) || !['image','video'].includes(String(kind))) return { ok: false, message: 'Invalid background type.' };
    const filters = kind === 'image'
      ? [{ name: 'Images', extensions: ['png','jpg','jpeg','webp','gif'] }]
      : [{ name: 'Videos', extensions: ['mp4','webm','m4v'] }];
    const picked = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters });
    if (picked.canceled || !picked.filePaths?.[0]) return { ok: false, cancelled: true };
    try {
      const source = picked.filePaths[0];
      const stat = fs.statSync(source);
      const maxBytes = kind === 'video' ? 150 * 1024 * 1024 : 25 * 1024 * 1024;
      if (stat.size <= 0 || stat.size > maxBytes) return { ok: false, message: kind === 'video' ? 'Choose a video smaller than 150 MB.' : 'Choose an image smaller than 25 MB.' };
      const ext = path.extname(source).toLowerCase();
      const allowed = kind === 'image' ? ['.png','.jpg','.jpeg','.webp','.gif'] : ['.mp4','.webm','.m4v'];
      if (!allowed.includes(ext)) return { ok: false, message: 'That background file type is not supported.' };
      const filename = `${crypto.randomUUID()}${ext}`;
      const destination = path.join(userFolders.homeBackgrounds, filename);
      fs.copyFileSync(source, destination);
      state.settings.homeBackgroundMedia = filename;
      state.settings.homeBackgroundMediaType = kind;
      state.settings.homeBackgroundMode = kind;
      refreshOpenNewTabs(); sendState(); schedulePersist();
      return { ok: true, filename, kind };
    } catch (error) {
      console.error('[Beta] Home background import failed:', error);
      return { ok: false, message: error.message || 'Could not import that background.' };
    }
  });
  ipcMain.handle('home:clear-background', (event) => {
    if (!isChromeSender(event)) return false;
    state.settings.homeBackgroundMedia = '';
    state.settings.homeBackgroundMediaType = '';
    state.settings.homeBackgroundMode = 'preset';
    refreshOpenNewTabs(); sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('newtab:search', async (event, query) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || !event.sender.getURL().includes('newtab.html')) return false;
    const text = String(query || '').trim().slice(0, 300);
    if (!text) return false;
    // Resolve and reserve the destination before recording the search. recordSearch
    // refreshes every other open Home tab; this tab must already be marked as a
    // Google destination so it is not reloaded to newtab.html concurrently.
    const target = normalizeInput(text);
    if (!target || !/^https:\/\//i.test(target)) return false;
    const previousUrl = tab.url;
    const previousTitle = tab.title;
    tab.url = target;
    tab.title = target;
    tab.loading = true;
    tab.hasLoaded = true;
    recordSearch(text);
    sendTabs();
    try {
      await event.sender.loadURL(target);
      schedulePersist();
      return true;
    } catch (error) {
      tab.url = previousUrl || INTERNAL_NEW_TAB;
      tab.title = previousTitle || 'New Tab';
      tab.loading = false;
      tab.hasLoaded = true;
      appendRuntimeLog(`New-tab search navigation failed (Google); restored Home state: ${error.stack || error.message}`);
      toast(`Google search could not be opened: ${error.message}`, 'error');
      sendTabs();
      return false;
    }
  });
  ipcMain.handle('rewards:claim-daily', (event) => {
    if (!isChromeSender(event)) return { ok: false };
    ensureDailyState();
    const today = localDateKey();
    if (state.rewards.lastDailyClaim === today) return { ok: false, message: 'Daily reward already claimed.' };
    const yesterday = localDateKey(new Date(Date.now() - 86400000));
    state.rewards.streak = state.rewards.lastDailyClaim === yesterday ? Math.min(365, (Number(state.rewards.streak) || 0) + 1) : 1;
    state.rewards.lastDailyClaim = today;
    state.rewards.credits = (Number(state.rewards.credits) || 0) + 10;
    grantXp(25);
    addCreditLedger(10, 'Daily check-in reward');
    sendState(); schedulePersist(); refreshOpenNewTabs();
    return { ok: true, rewards: rewardSnapshot() };
  });
  ipcMain.handle('rewards:claim-search', (event) => {
    if (!isChromeSender(event)) return { ok: false };
    ensureDailyState();
    if (state.rewards.daily.searches < 3) return { ok: false, message: 'Complete 3 searches first.' };
    if (state.rewards.daily.searchRewardClaimed) return { ok: false, message: 'Search reward already claimed today.' };
    state.rewards.daily.searchRewardClaimed = true;
    state.rewards.credits = (Number(state.rewards.credits) || 0) + 15;
    grantXp(30);
    addCreditLedger(15, 'Daily search challenge');
    sendState(); schedulePersist(); refreshOpenNewTabs();
    return { ok: true, rewards: rewardSnapshot() };
  });
  ipcMain.handle('tools:checklist-add', (event, title) => {
    if (!isChromeSender(event)) return false;
    const clean = String(title || '').trim().slice(0, 120);
    if (!clean) return false;
    state.toolsChecklist.unshift({ id: crypto.randomUUID(), title: clean, done: false, createdAt: new Date().toISOString() });
    state.toolsChecklist = state.toolsChecklist.slice(0, 100);
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('tools:checklist-toggle', (event, id, done) => {
    if (!isChromeSender(event)) return false;
    const item = state.toolsChecklist.find((entry) => entry.id === String(id));
    if (!item) return false;
    item.done = !!done; sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('tools:checklist-remove', (event, id) => {
    if (!isChromeSender(event)) return false;
    state.toolsChecklist = state.toolsChecklist.filter((entry) => entry.id !== String(id));
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('bookmarks:update', (event, id, updates) => {
    if (!isChromeSender(event)) return false;
    const bookmark = state.bookmarks.find((item) => item.id === String(id));
    if (!bookmark || !updates || typeof updates !== 'object') return false;
    if (typeof updates.title === 'string') bookmark.title = updates.title.trim().slice(0, 80) || bookmark.title;
    if (typeof updates.folder === 'string') {
      const folder = updates.folder.trim().slice(0, 32) || 'General';
      if (!state.bookmarkFolders.includes(folder)) state.bookmarkFolders.push(folder);
      bookmark.folder = folder;
    }
    if (typeof updates.color === 'string' && /^#[0-9a-f]{6}$/i.test(updates.color)) bookmark.color = updates.color;
    sendState(); schedulePersist(); refreshOpenNewTabs(); return true;
  });
  ipcMain.handle('bookmarks:create-folder', (event, name) => {
    if (!isChromeSender(event)) return false;
    const folder = String(name || '').trim().slice(0, 32);
    if (!folder) return false;
    if (!state.bookmarkFolders.includes(folder)) state.bookmarkFolders.push(folder);
    sendState(); schedulePersist(); return folder;
  });
  ipcMain.handle('marketplace:publish', (event, rawItem) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    try {
      if (!state.betaAccount?.id) return { ok: false, message: 'Create your local Veyro Account profile before publishing.' };
      const listing = normalizeMarketplaceListing(rawItem);
      const publishingFee = CREATOR_PUBLISHING_FEE;
      if ((Number(state.rewards.credits) || 0) < publishingFee) return { ok: false, message: `Publishing costs ${publishingFee} C. You currently have ${state.rewards.credits} C.` };
      listing.id = crypto.randomUUID();
      listing.sellerId = state.betaAccount.id;
      listing.sellerName = state.betaAccount.displayName;
      listing.createdAt = new Date().toISOString();
      listing.source = 'local';
      state.rewards.credits -= publishingFee;
      addCreditLedger(-publishingFee, `Creator publishing fee: ${listing.name}`);
      state.marketplace.listings.unshift(listing);
      persistNow();
      sendState();
      return { ok: true, listing, publishingFee, rewards: rewardSnapshot() };
    } catch (error) { return { ok: false, message: error.message }; }
  });
  ipcMain.handle('marketplace:buy', (event, listingId) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const listing = state.marketplace.listings.find((item) => item.id === String(listingId));
    if (!listing) return { ok: false, message: 'This listing is not available.' };
    if (listing.sellerId === state.betaAccount?.id || listing.sellerId === 'local-user') return { ok: false, message: 'You cannot buy your own listing.' };
    if (state.marketplace.purchases.some((item) => item.listingId === listing.id)) return { ok: false, message: 'Already in your library.' };
    const price = Math.max(0, Math.floor(Number(listing.priceCredits) || 0));
    if (state.rewards.credits < price) return { ok: false, message: `You need ${price - state.rewards.credits} more credits.` };
    state.rewards.credits -= price;
    if (price > 0) addCreditLedger(-price, `Marketplace purchase: ${listing.name}`);
    state.marketplace.purchases.unshift({ listingId: listing.id, purchasedAt: new Date().toISOString(), priceCredits: price });
    try { installMarketplaceItem(listing); }
    catch (error) {
      state.marketplace.purchases = state.marketplace.purchases.filter((item) => item.listingId !== listing.id);
      state.rewards.credits += price;
      if (price > 0) addCreditLedger(price, `Refund: ${listing.name}`);
      sendState(); schedulePersist();
      return { ok: false, message: error.message };
    }
    sendState(); schedulePersist(); refreshOpenNewTabs();
    return { ok: true, rewards: rewardSnapshot(), message: `${listing.name} added to your library.` };
  });
  ipcMain.handle('marketplace:export', async (event, listingId) => {
    if (!isChromeSender(event)) return false;
    const listing = state.marketplace.listings.find((item) => item.id === String(listingId));
    if (!listing) return false;
    const picked = await dialog.showSaveDialog({ defaultPath: `${listing.id}.betashop.json`, filters: [{ name: 'Beta Shop package', extensions: ['json'] }] });
    if (picked.canceled || !picked.filePath) return false;
    return safeJsonWrite(picked.filePath, { format: 'betashop', version: 1, listing: { ...listing, id: crypto.randomUUID(), sellerId: 'external', sellerName: listing.sellerName || 'Community creator' } });
  });
  ipcMain.handle('marketplace:import', async (event) => {
    if (!isChromeSender(event)) return false;
    const picked = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Beta Shop package', extensions: ['json'] }] });
    if (picked.canceled || !picked.filePaths[0]) return false;
    try {
      const packageStats = fs.statSync(picked.filePaths[0]);
      if (packageStats.size > 1024 * 1024) throw new Error('Shop packages must be smaller than 1 MB.');
      const data = JSON.parse(fs.readFileSync(picked.filePaths[0], 'utf8'));
      if (data.format !== 'betashop' || data.version !== 1 || !data.listing) throw new Error('This is not a supported Beta Shop package.');
      const listing = normalizeMarketplaceListing(data.listing);
      listing.id = crypto.randomUUID(); listing.sellerId = 'external'; listing.sellerName = String(data.listing.sellerName || 'Community creator').slice(0, 40); listing.source = 'imported'; listing.createdAt = new Date().toISOString();
      state.marketplace.listings.unshift(listing); sendState(); schedulePersist();
      return true;
    } catch (error) { toast(`Could not import shop item: ${error.message}`, 'error'); return false; }
  });
  ipcMain.handle('network:check-online', async (event) => {
    if (!isChromeSender(event)) return { online: false, reason: 'unauthorized' };
    const now = Date.now();
    if (connectivityCache.online !== null && now - connectivityCache.checkedAt < 20000) return { ...connectivityCache, cached: true };
    if (typeof net.fetch !== 'function') return { online: false, checkedAt: now, reason: 'Network checks are unavailable in this runtime.' };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await net.fetch(`https://speed.cloudflare.com/__down?bytes=0&beta_online=${now}`, { signal: controller.signal, headers: { 'Cache-Control': 'no-cache, no-store' } });
      connectivityCache = { online: !!response.ok, checkedAt: Date.now() };
    } catch (error) {
      connectivityCache = { online: false, checkedAt: Date.now(), reason: String(error?.message || 'Connection check failed.') };
    } finally { clearTimeout(timeout); }
    return { ...connectivityCache, cached: false };
  });

  ipcMain.handle('offline:open-hub', (event) => {
    if (!isChromeSender(event)) return false;
    const active = getActiveTab();
    const created = createTab(INTERNAL_OFFLINE, { workspaceId: active?.workspaceId || state.activeWorkspaceId });
    return !!created;
  });

  ipcMain.handle('offline:retry', (event) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || tab.url !== INTERNAL_OFFLINE) return { ok: false, message: 'This recovery page is no longer active.' };
    const target = String(tab.failedNavigationUrl || '');
    if (!/^https?:\/\//i.test(target)) return { ok: false, message: 'There is no failed web address to retry.' };
    tab.url = target;
    tab.title = target;
    tab.loading = true;
    tab.failedNavigationUrl = '';
    sendTabs();
    event.sender.loadURL(target).catch((error) => loadOfflineFallback(tab, target, -2, error.message));
    return { ok: true };
  });

  ipcMain.handle('offline:get-state', (event) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || tab.url !== INTERNAL_OFFLINE) return null;
    ensureOfflineGameState();
    return { claimed: [...state.rewards.offlineGames.claimed], xpGranted: state.rewards.offlineGames.xpGranted, date: state.rewards.offlineGames.date };
  });

  ipcMain.handle('offline:complete-game', (event, gameId, rawScore) => {
    const tab = [...tabs.values()].find((item) => item.view.webContents === event.sender);
    if (!tab || tab.url !== INTERNAL_OFFLINE) return { ok: false, message: 'Offline games are only available on the Veyro recovery page.' };
    const games = {
      'tap-rush': { minimum: 10, xp: 12, name: 'Tap Rush' },
      'memory-pairs': { minimum: 6, xp: 15, name: 'Memory Pairs' },
      'quick-math': { minimum: 5, xp: 10, name: 'Quick Math' }
    };
    const game = games[String(gameId || '')];
    const score = Math.floor(Number(rawScore) || 0);
    if (!game || score < game.minimum) return { ok: false, message: 'Finish the mini-game first to claim its reward.' };
    ensureOfflineGameState();
    if (state.rewards.offlineGames.claimed.includes(gameId)) return { ok: false, alreadyClaimed: true, message: `Today's ${game.name} XP reward has already been claimed.` };
    if (state.rewards.offlineGames.xpGranted >= 40) return { ok: false, message: 'The daily offline-game XP limit has been reached.' };
    const xp = Math.min(game.xp, 40 - state.rewards.offlineGames.xpGranted);
    state.rewards.offlineGames.claimed.push(gameId);
    state.rewards.offlineGames.xpGranted += xp;
    grantXp(xp);
    persistNow();
    sendState();
    return { ok: true, game: game.name, xp, rewards: rewardSnapshot(), message: `You earned ${xp} XP from ${game.name}.` };
  });

  ipcMain.handle('network:speed-test', async (event) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const sender = event.sender;
    const senderId = sender.id;
    if (activeSpeedTests.has(senderId)) return { ok: false, message: 'A speed test is already running.' };
    if (typeof net.fetch !== 'function') return { ok: false, message: 'This Electron build does not provide the network request service needed for the test.' };

    const controller = new AbortController();
    activeSpeedTests.set(senderId, controller);
    const hardTimeout = setTimeout(() => controller.abort(new Error('Speed test timed out after 90 seconds.')), 90000);
    const progress = (stage, percent, message) => {
      try { if (!sender.isDestroyed()) sender.send('network:speed-progress', { stage, percent, message }); } catch { /* Window may have closed. */ }
    };
    const measurement = async (url, options = {}) => {
      const start = Date.now();
      const response = await net.fetch(url, {
        method: options.method || 'GET',
        headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache', ...(options.headers || {}) },
        body: options.body,
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Measurement server returned HTTP ${response.status}.`);
      const data = await response.arrayBuffer();
      return { durationMs: Math.max(1, Date.now() - start), bytes: data.byteLength };
    };

    try {
      const base = 'https://speed.cloudflare.com';
      const pingSamples = [];
      let failedPings = 0;
      progress('ping', 8, 'Checking connection latency...');
      for (let index = 0; index < 5; index += 1) {
        if (controller.signal.aborted) throw controller.signal.reason || new Error('Speed test cancelled.');
        try {
          const result = await measurement(`${base}/__down?bytes=0&beta_probe=${Date.now()}_${index}`);
          pingSamples.push(result.durationMs);
        } catch (error) {
          if (controller.signal.aborted) throw error;
          failedPings += 1;
        }
        progress('ping', 8 + Math.round((index + 1) / 5 * 22), `Latency probe ${index + 1} of 5...`);
      }
      if (!pingSamples.length) throw new Error('Could not reach the Cloudflare measurement server. Check your connection, firewall or proxy.');
      const ordered = [...pingSamples].sort((a, b) => a - b);
      const pingMs = Math.round(ordered[Math.floor(ordered.length / 2)] * 10) / 10;
      const jitterMs = pingSamples.length > 1
        ? Math.round((pingSamples.slice(1).reduce((sum, value, index) => sum + Math.abs(value - pingSamples[index]), 0) / (pingSamples.length - 1)) * 10) / 10
        : 0;

      progress('download', 38, 'Measuring download speed (8 MB test)...');
      const downloadBytes = 8 * 1024 * 1024;
      const download = await measurement(`${base}/__down?bytes=${downloadBytes}&beta_download=${Date.now()}`);
      const downloadMbps = Math.round((download.bytes * 8 / (download.durationMs / 1000) / 1000000) * 10) / 10;

      progress('upload', 72, 'Measuring upload speed (2 MB test)...');
      const uploadBytes = 2 * 1024 * 1024;
      const uploadPayload = Buffer.alloc(uploadBytes, 66);
      const upload = await measurement(`${base}/__up?bytes=${uploadBytes}`, {
        method: 'POST',
        body: uploadPayload,
        headers: { 'Content-Type': 'application/octet-stream' }
      });
      const uploadMbps = Math.round((uploadBytes * 8 / (upload.durationMs / 1000) / 1000000) * 10) / 10;

      const result = {
        ok: true, pingMs, jitterMs, downloadMbps, uploadMbps,
        packetLossPct: Math.round(failedPings / 5 * 100),
        testedAt: new Date().toISOString(),
        bytesDownloaded: download.bytes, bytesUploaded: uploadBytes,
        server: 'Cloudflare'
      };
      state.networkTest = result;
      progress('complete', 100, 'Connection test complete.');
      schedulePersist();
      sendState();
      refreshOpenNewTabs();
      return result;
    } catch (error) {
      const cancelled = controller.signal.aborted;
      const message = cancelled ? 'Speed test cancelled.' : String(error?.message || 'The speed test failed.');
      progress(cancelled ? 'cancelled' : 'error', 0, message);
      return { ok: false, cancelled, message };
    } finally {
      clearTimeout(hardTimeout);
      activeSpeedTests.delete(senderId);
    }
  });
  ipcMain.handle('network:speed-test-cancel', (event) => {
    if (!isChromeSender(event)) return false;
    const controller = activeSpeedTests.get(event.sender.id);
    if (!controller) return false;
    controller.abort(new Error('Speed test cancelled by the user.'));
    return true;
  });

  ipcMain.handle('sessions:save', (event, rawName) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const name = String(rawName || '').trim().slice(0, 40);
    if (name.length < 2) return { ok: false, message: 'Enter a session name with at least two characters.' };
    const saved = {
      id: crypto.randomUUID(), name, savedAt: new Date().toISOString(),
      activeWorkspaceId: state.activeWorkspaceId, activeTabId,
      workspaces: state.workspaces.map(({ id, name: workspaceName, color }) => ({ id, name: workspaceName, color })),
      tabs: [...tabs.values()].map((tab) => ({
        id: crypto.randomUUID(), url: tab.internalPage ? (tab.returnUrl || INTERNAL_NEW_TAB) : tab.url,
        title: tab.internalPage ? (tab.returnTitle || tab.title) : tab.title,
        internalPage: tab.internalPage || null,
            returnUrl: tab.internalPage ? (tab.returnUrl || INTERNAL_NEW_TAB) : '',
        returnFavicon: tab.internalPage ? (tab.returnFavicon || '') : '',
        workspaceId: tab.workspaceId, pinned: !!tab.pinned, failedNavigationUrl: tab.failedNavigationUrl || ''
      }))
    };
    if (!saved.tabs.length) return { ok: false, message: 'There are no open tabs to save.' };
    state.savedSessions = [saved, ...(state.savedSessions || []).filter((item) => item.name.toLowerCase() !== name.toLowerCase())].slice(0, 30);
    schedulePersist(); sendState();
    return { ok: true, session: saved, savedSessions: state.savedSessions };
  });
  ipcMain.handle('sessions:restore', (event, sessionId) => {
    if (!isChromeSender(event)) return { ok: false, message: 'Not authorized.' };
    const saved = (state.savedSessions || []).find((item) => item.id === String(sessionId));
    if (!saved || !Array.isArray(saved.tabs) || !saved.tabs.length) return { ok: false, message: 'That saved session is unavailable.' };
    for (const tab of tabs.values()) {
      try { mainWindow?.contentView.removeChildView(tab.view); } catch { /* already detached */ }
      try { if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy(); } catch { /* already closed */ }
    }
    tabs.clear();
    activeTabId = null;
    if (Array.isArray(saved.workspaces) && saved.workspaces.length) {
      const safeWorkspaces = saved.workspaces.filter((item) => item && typeof item.id === 'string').slice(0, 20);
      if (safeWorkspaces.length) state.workspaces = safeWorkspaces;
    }
    if (!state.workspaces.some((item) => item.id === saved.activeWorkspaceId)) state.activeWorkspaceId = state.workspaces[0]?.id || 'personal';
    else state.activeWorkspaceId = saved.activeWorkspaceId;
    const entries = saved.tabs.slice(0, 40);
    // Every built-in Beta page belongs to the currently selected browser tab.
    // Restore every saved tab as an ordinary browser tab.
    for (const entry of entries) {
      const workspaceId = state.workspaces.some((item) => item.id === entry.workspaceId) ? entry.workspaceId : state.activeWorkspaceId;
      createTab(entry.url || INTERNAL_NEW_TAB, {
        id: entry.id || crypto.randomUUID(), title: entry.title, workspaceId, pinned: !!entry.pinned,
        failedNavigationUrl: entry.failedNavigationUrl || '', internalPage: entry.internalPage || null,
        returnUrl: entry.returnUrl || entry.url || INTERNAL_NEW_TAB, returnTitle: entry.returnTitle || entry.title || '',
        returnFavicon: entry.returnFavicon || '',
        internalBackStack: Array.isArray(entry.internalBackStack) ? entry.internalBackStack : [],
        internalForwardStack: Array.isArray(entry.internalForwardStack) ? entry.internalForwardStack : [],
        activate: false
      });
    }
    const target = tabs.has(saved.activeTabId) ? saved.activeTabId : [...tabs.keys()][0];
    activateTab(target);
    sendTabs(); sendState(); schedulePersist();
    return { ok: true, restored: tabs.size };
  });
  ipcMain.handle('sessions:delete', (event, sessionId) => {
    if (!isChromeSender(event)) return false;
    const before = (state.savedSessions || []).length;
    state.savedSessions = (state.savedSessions || []).filter((item) => item.id !== String(sessionId));
    if (state.savedSessions.length === before) return false;
    sendState(); schedulePersist(); return true;
  });

  ipcMain.handle('tabs:create', (event, url, options = {}) => {
    if (!isChromeSender(event)) return null;
    // Ctrl+T and the + button always create a real fresh browser tab.
    return createTab(url || INTERNAL_NEW_TAB, {
      panelFocus: typeof options?.panelFocus === 'string' ? options.panelFocus.slice(0, 40) : ''
    }).id;
  });
  ipcMain.handle('tabs:open-beta-page', (event, url, options = {}) => {
    if (!isChromeSender(event)) return null;
    return openBetaPage(url, {
      panelFocus: typeof options?.panelFocus === 'string' ? options.panelFocus.slice(0, 40) : '',
      workspaceId: typeof options?.workspaceId === 'string' ? options.workspaceId : undefined
    });
  });
  ipcMain.handle('tabs:activate', (event, id) => isChromeSender(event) ? activateTab(String(id)) : false);
  ipcMain.handle('tabs:close', (event, id) => isChromeSender(event) ? closeTab(String(id)) : false);
  ipcMain.handle('tabs:reorder', (event, ids) => { if (isChromeSender(event)) reorderTabs(ids); return true; });
  ipcMain.handle('page:navigate', (event, value) => isChromeSender(event) ? navigateActive(value) : false);
  ipcMain.handle('page:back', (event) => {
    if (!isChromeSender(event)) return false;
    const tab = getActiveTab(); if (!tab) return false;
    if (tab.internalPage) {
      if (tab.internalBackStack.length) {
        tab.internalForwardStack.push(tab.internalPage);
        tab.internalPage = tab.internalBackStack.pop();
        setInternalPanelIdentity(tab, tab.internalPage);
        panelOpen = true;
        try { mainWindow.contentView.removeChildView(tab.view); } catch { /* detached */ }
        send('app:open-panel', { panel: tab.internalPage });
      } else {
        tab.internalForwardStack.push(tab.internalPage);
        tab.internalPage = null;
        tab.url = tab.returnUrl || INTERNAL_NEW_TAB;
        tab.title = tab.returnTitle || (tab.url === INTERNAL_NEW_TAB ? 'New Tab' : tab.url);
        tab.favicon = tab.returnFavicon || '';
        tab.returnUrl = ''; tab.returnTitle = ''; tab.returnFavicon = '';
        panelOpen = false; send('app:close-panel', {}); syncActiveView(); sendTabs(); updateNavigationState(tab);
      }
      schedulePersist(); return true;
    }
    if (tab.view.webContents.canGoBack()) tab.view.webContents.goBack();
    return true;
  });
  ipcMain.handle('page:forward', (event) => {
    if (!isChromeSender(event)) return false;
    const tab = getActiveTab(); if (!tab) return false;
    if (!tab.internalPage && tab.internalForwardStack.length) {
      tab.internalPage = tab.internalForwardStack.pop();
      setInternalPanelIdentity(tab, tab.internalPage);
      panelOpen = true;
      try { mainWindow.contentView.removeChildView(tab.view); } catch { /* detached */ }
      send('app:open-panel', { panel: tab.internalPage });
      return true;
    }
    if (tab.view.webContents.canGoForward()) tab.view.webContents.goForward(); return true;
  });
  ipcMain.handle('page:reload', (event) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); if (tab) tab.view.webContents.reload(); return true; });
  ipcMain.handle('page:stop', (event) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); if (tab) tab.view.webContents.stop(); return true; });
  ipcMain.handle('page:home', (event) => isChromeSender(event) ? !!openBetaPage(INTERNAL_NEW_TAB) : false);
  ipcMain.handle('page:open-url', (event, url, newTab = false) => {
    if (!isChromeSender(event)) return false;
    const target = normalizeInput(url);
    if (!target) return false;
    if (newTab) createTab(target); else navigateActive(target);
    return true;
  });
  ipcMain.on('ui:content-bounds', (event, rect) => { if (isChromeSender(event)) applyContentBounds(rect); });
  ipcMain.on('ui:panel-open', (event, open) => {
    if (!isChromeSender(event)) return;
    panelOpen = !!open;
    syncActiveView();
  });
  ipcMain.on('ui:overlay-modal', (event, open) => {
    if (!isChromeSender(event)) return;
    chromeOverlayOpen = !!open;
    syncActiveView();
  });
  ipcMain.on('ui:panel-page', (event, rawPage) => {
    if (!isChromeSender(event)) return;
    const tab = getActiveTab(); if (!tab) return;
    const page = rawPage == null ? null : String(rawPage);
    if (page && INTERNAL_PANEL_TITLES[page]) {
      if (tab.internalPage && tab.internalPage !== page) tab.internalBackStack.push(tab.internalPage);
      if (!tab.internalPage) { tab.returnUrl = tab.url; tab.returnTitle = tab.title; tab.returnFavicon = tab.favicon || ''; }
      tab.internalForwardStack = [];
      setInternalPanelIdentity(tab, page);
      try { mainWindow.contentView.removeChildView(tab.view); } catch { /* detached */ }
      send('page:info', { id: tab.id, url: tab.url, title: tab.title, canGoBack: true, canGoForward: false, loading: false });
    } else if (tab.internalPage) {
      tab.internalPage = null;
      tab.url = tab.returnUrl || INTERNAL_NEW_TAB;
      tab.title = tab.returnTitle || (tab.url === INTERNAL_NEW_TAB ? 'New Tab' : tab.url);
      tab.favicon = tab.returnFavicon || '';
      tab.returnUrl = ''; tab.returnTitle = ''; tab.returnFavicon = '';
      panelOpen = false; syncActiveView(); sendTabs(); updateNavigationState(tab); schedulePersist();
    }
  });
  ipcMain.handle('bookmarks:add', (event) => {
    if (!isChromeSender(event)) return false;
    const tab = getActiveTab();
    if (!tab || !/^https?:\/\//.test(tab.url)) return false;
    const existing = state.bookmarks.find((item) => item.url === tab.url);
    if (existing) return existing;
    const item = { id: crypto.randomUUID(), url: tab.url, title: tab.title || tab.url, folder: 'General', addedAt: new Date().toISOString(), favicon: tab.favicon || '' };
    state.bookmarks.unshift(item);
    refreshOpenNewTabs();
    sendState(); schedulePersist(); return item;
  });
  ipcMain.handle('bookmarks:remove', (event, url) => {
    if (!isChromeSender(event)) return false;
    state.bookmarks = state.bookmarks.filter((item) => item.url !== String(url));
    refreshOpenNewTabs();
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('history:clear', (event) => {
    if (!isChromeSender(event)) return false;
    state.history = []; sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('settings:set', (event, key, value) => {
    if (!isChromeSender(event)) return false;
    const allowed = new Set(Object.keys(DEFAULT_SETTINGS));
    if (!allowed.has(String(key))) return false;
    if (key === 'searchEngine') value = 'google';
    if (key === 'betaGoSearchUrl') value = DEFAULT_BETAGO_SEARCH_URL;
    if (key === 'theme' && !getThemeCatalog().some((theme) => theme.id === value)) return false;
    if (key === 'appIcon') {
      if (!['veyro','ocean','violet','aurora','sunset'].includes(value)) return false;
    }
    if (key === 'tabPosition' && !['top', 'bottom', 'left', 'right'].includes(value)) return false;
    if (key === 'sidebarSide' && !['left', 'right'].includes(value)) return false;
    if (key === 'homeBackground' && !['mist', 'dawn', 'sage', 'lavender', 'midnight', 'sky', 'coast', 'aurora', 'ember', 'clouds'].includes(value)) return false;
    if (key === 'homeBackgroundMode' && !['preset','solid','gradient','image','video'].includes(value)) return false;
    if (['homeBackgroundColor','homeGradientStart','homeGradientEnd'].includes(key) && !/^#[0-9a-f]{6}$/i.test(String(value || ''))) return false;
    if (key === 'homeGradientAngle' && ![0,45,90,135,180,225,270,315].includes(Number(value))) return false;
    if (key === 'uiFont' && !FONT_CHOICES.includes(value)) return false;
    if (['buttonColor', 'buttonHoverColor', 'videoButtonColor', 'videoButtonHoverColor'].includes(key) && !/^#[0-9a-f]{6}$/i.test(String(value || ''))) return false;
    if (key === 'videoButtonShape' && !['circle', 'rounded', 'square'].includes(value)) return false;
    if (key === 'sidebarWidth' && ![154, 174, 194, 214, 234].includes(Number(value))) return false;
    if (key === 'buttonShape' && !['rounded', 'pill', 'square'].includes(value)) return false;
    if (key === 'bookmarkLayout' && !['comfortable', 'compact', 'grid'].includes(value)) return false;
    if (key === 'bookmarkSort' && !['manual', 'name', 'recent'].includes(value)) return false;
    if (key === 'homeRecentCount' && ![4, 6, 8, 10, 12].includes(Number(value))) return false;
    if (typeof DEFAULT_SETTINGS[key] === 'boolean' && typeof value !== 'boolean') return false;
    if (key === 'homeGreeting') value = String(value || '').trim().slice(0, 32);
    if (key === 'homeGradientAngle') value = Number(value);
    if (key === 'startPage') {
      const startup = String(value || '').trim();
      if (startup !== INTERNAL_NEW_TAB) {
        let parsed;
        try { parsed = new URL(startup); } catch { return false; }
        if (parsed.protocol !== 'https:' || !parsed.hostname || startup.length > 500) return false;
      }
      value = startup;
    }
    state.settings[key] = value;
    if (key === 'theme') applyNativeTheme();
    if (key === 'appIcon') { applyNativeAppIcon(); repairInstalledShortcuts(value); }
    if (String(key).startsWith('video')) refreshVideoControls();
    if (key === 'theme' || key === 'searchEngine' || key === 'betaGoSearchUrl' || key.startsWith('home') || key === 'uiFont' || key === 'bookmarkLayout' || key === 'bookmarkSort') refreshOpenNewTabs();
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('themes:save', (event, rawTheme) => {
    if (!isChromeSender(event)) return false;
    try {
      const theme = normalizeTheme(rawTheme);
      const filename = `${theme.id}.veyrotheme.json`;
      safeJsonWrite(path.join(userFolders.themes, filename), theme);
      if (!state.customThemes.includes(theme.id)) state.customThemes.push(theme.id);
      state.settings.theme = theme.id;
      applyNativeTheme();
      refreshOpenNewTabs();
      sendState(); schedulePersist(); return theme;
    } catch (error) { toast(error.message, 'error'); return false; }
  });
  ipcMain.handle('themes:import', async (event) => {
    if (!isChromeSender(event)) return false;
    const picked = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Veyro Theme', extensions: ['veyrotheme', 'betatheme', 'json'] }] });
    if (picked.canceled || !picked.filePaths[0]) return false;
    try {
      const theme = normalizeTheme(JSON.parse(fs.readFileSync(picked.filePaths[0], 'utf8')));
      safeJsonWrite(path.join(userFolders.themes, `${theme.id}.veyrotheme.json`), theme);
      if (!state.customThemes.includes(theme.id)) state.customThemes.push(theme.id);
      state.settings.theme = theme.id;
      applyNativeTheme();
      refreshOpenNewTabs();
      sendState(); schedulePersist(); return theme;
    } catch (error) { toast(`Theme import failed: ${error.message}`, 'error'); return false; }
  });
  ipcMain.handle('themes:export', async (event) => {
    if (!isChromeSender(event)) return false;
    const theme = getThemeCatalog().find((item) => item.id === state.settings.theme) || getThemeCatalog()[0];
    if (!theme) return false;
    const picked = await dialog.showSaveDialog({
      defaultPath: `${theme.id}.veyrotheme.json`,
      filters: [{ name: 'Veyro Theme', extensions: ['veyrotheme.json', 'betatheme.json', 'json'] }]
    });
    if (picked.canceled || !picked.filePath) return false;
    try {
      fs.writeFileSync(picked.filePath, JSON.stringify(theme, null, 2), 'utf8');
      toast(`Exported ${theme.name}.`, 'success');
      return true;
    } catch (error) { toast(`Theme export failed: ${error.message}`, 'error'); return false; }
  });
  ipcMain.handle('extensions:choose', async (event) => {
    if (!isChromeSender(event)) return false;
    const picked = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (picked.canceled || !picked.filePaths[0]) return false;
    const extensionPath = picked.filePaths[0];
    const manifestPath = path.join(extensionPath, 'manifest.json');
    if (!fs.existsSync(manifestPath)) { toast('That folder does not contain manifest.json.', 'error'); return false; }
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const loaded = await browserSession.extensions.loadExtension(extensionPath);
      const record = { id: loaded.id, name: loaded.name || manifest.name || path.basename(extensionPath), version: loaded.version || manifest.version || '?', path: extensionPath };
      state.extensions = state.extensions.filter((item) => item.id !== record.id);
      state.extensions.push(record);
      sendState(); schedulePersist(); toast(`Extension loaded: ${record.name}`, 'success'); return record;
    } catch (error) {
      toast(`Extension could not be loaded: ${error.message}`, 'error'); return false;
    }
  });
  ipcMain.handle('extensions:remove', async (event, id) => {
    if (!isChromeSender(event)) return false;
    try { browserSession.extensions.removeExtension(String(id)); } catch (error) { console.warn(error.message); }
    state.extensions = state.extensions.filter((item) => item.id !== String(id));
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('workspaces:create', (event, name) => {
    if (!isChromeSender(event)) return false;
    const clean = String(name || '').trim().slice(0, 28);
    if (!clean) return false;
    const workspace = { id: crypto.randomUUID(), name: clean, color: '#7d9bc9' };
    state.workspaces.push(workspace);
    state.activeWorkspaceId = workspace.id;
    createTab(INTERNAL_NEW_TAB, { workspaceId: workspace.id });
    sendState(); schedulePersist(); return workspace;
  });
  ipcMain.handle('workspaces:switch', (event, id) => {
    if (!isChromeSender(event)) return false;
    if (!state.workspaces.some((item) => item.id === id)) return false;
    state.activeWorkspaceId = id;
    const existing = [...tabs.values()].filter((tab) => tab.workspaceId === id);
    if (existing.length) activateTab(existing[existing.length - 1].id);
    else createTab(INTERNAL_NEW_TAB, { workspaceId: id });
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('workspaces:move-tab', (event, tabId, workspaceId) => {
    if (!isChromeSender(event)) return false;
    const tab = tabs.get(String(tabId));
    if (!tab || !state.workspaces.some((item) => item.id === workspaceId)) return false;
    tab.workspaceId = workspaceId; sendTabs(); sendState(); return true;
  });
  ipcMain.handle('downloads:open-folder', (event) => isChromeSender(event) ? shell.openPath(userFolders.downloads) : false);
  ipcMain.handle('downloads:open', (event, id) => {
    if (!isChromeSender(event)) return false;
    const item = state.downloads.find((entry) => entry.id === id);
    if (!item || !item.path || !fs.existsSync(item.path)) return false;
    shell.openPath(item.path); return true;
  });
  ipcMain.handle('downloads:show', (event, id) => {
    if (!isChromeSender(event)) return false;
    const item = state.downloads.find((entry) => entry.id === id);
    if (!item?.path || !fs.existsSync(item.path)) return false;
    shell.showItemInFolder(item.path); return true;
  });
  ipcMain.handle('downloads:cancel', (event, id) => {
    if (!isChromeSender(event)) return false;
    const item = activeDownloads.get(id); if (item) item.cancel(); return !!item;
  });
  ipcMain.handle('downloads:clear', (event) => {
    if (!isChromeSender(event)) return false;
    state.downloads = state.downloads.filter((item) => item.status === 'downloading');
    sendState(); schedulePersist(); return true;
  });
  ipcMain.handle('privacy:clear-cookies', async (event) => {
    if (!isChromeSender(event)) return false;
    await browserSession.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] });
    await browserSession.clearCache();
    toast('Cookies and site storage cleared.', 'success'); return true;
  });
  ipcMain.handle('page:devtools', (event) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); if (tab) tab.view.webContents.toggleDevTools(); return true; });
  ipcMain.handle('page:find', (event, text) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); if (tab && text) tab.view.webContents.findInPage(String(text)); return true; });
  ipcMain.handle('page:stop-find', (event) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); if (tab) tab.view.webContents.stopFindInPage('clearSelection'); return true; });
  ipcMain.handle('page:zoom', (event, value) => { if (!isChromeSender(event)) return false; const tab = getActiveTab(); const zoom = Math.max(0.5, Math.min(2, Number(value) || 1)); if (tab) tab.view.webContents.setZoomFactor(zoom); return zoom; });
  ipcMain.handle('window:minimize', (event) => { if (!isChromeSender(event)) return false; mainWindow.minimize(); return true; });
  ipcMain.handle('window:toggle-maximize', (event) => { if (!isChromeSender(event)) return false; if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize(); return mainWindow.isMaximized(); });
  ipcMain.handle('window:close', (event) => { if (!isChromeSender(event)) return false; mainWindow.close(); return true; });
  ipcMain.handle('updates:check', (event) => isChromeSender(event) ? performUpdateCheck(true) : false);
  ipcMain.handle('updates:download', async (event) => {
    if (!isChromeSender(event) || !updaterReady || updateDownloaded) return false;
    try {
      addUpdateLog('downloading', 'Downloading the update in the background...');
      send('updates:event', { type: 'downloading' });
      await autoUpdater.downloadUpdate();
      return true;
    } catch (error) {
      addUpdateLog('error', `Could not download update: ${error.message}`);
      return false;
    }
  });
  ipcMain.handle('updates:install', (event) => {
    if (!isChromeSender(event) || !updateDownloaded) return false;
    // NSIS updates run silently over the existing installation; they do not
    // create a second app folder or show the normal first-install wizard.
    autoUpdater.quitAndInstall(true, true); return true;
  });
}

function configureBrowserSession() {
  browserSession = session.fromPartition(PARTITION);
  // Electron appends its own product token to the default user agent. Some
  // websites reject that token or incorrectly tell users to install Chrome.
  // Keep the real Chromium version and platform details, but expose a normal
  // Chrome-compatible UA to websites in this browser partition.
  const nativeUserAgent = String(app.userAgentFallback || '');
  const websiteUserAgent = nativeUserAgent
    .replace(/\sElectron\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (websiteUserAgent) {
    app.userAgentFallback = websiteUserAgent;
    browserSession.setUserAgent(websiteUserAgent, 'en-US,en');
  }
  browserSession.setPermissionRequestHandler((_contents, permission, callback) => {
    const allowed = permission === 'notifications'
      ? state.settings.allowNotifications
      : ['media', 'audioCapture', 'videoCapture'].includes(permission)
        ? state.settings.allowCameraMicrophone
        : permission === 'geolocation'
          ? state.settings.allowLocation
          : false;
    callback(!!allowed);
  });
  browserSession.setPermissionCheckHandler((_contents, permission) => {
    if (permission === 'notifications') return !!state.settings.allowNotifications;
    if (['media', 'audioCapture', 'videoCapture'].includes(permission)) return !!state.settings.allowCameraMicrophone;
    if (permission === 'geolocation') return !!state.settings.allowLocation;
    return false;
  });
  browserSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...details.requestHeaders };
    if (state.settings.doNotTrack) headers.DNT = '1';
    callback({ requestHeaders: headers });
  });
  browserSession.on('will-download', (_event, item) => {
    const rawName = item.getFilename() || 'download';
    const filename = rawName.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 180) || 'download';
    const target = uniqueDownloadPath(filename);
    item.setSavePath(target);
    const record = {
      id: crypto.randomUUID(),
      filename: path.basename(target),
      url: item.getURL(),
      path: target,
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      status: 'downloading',
      startedAt: new Date().toISOString()
    };
    state.downloads.unshift(record);
    state.downloads = state.downloads.slice(0, 100);
    activeDownloads.set(record.id, item);
    send('downloads:changed', record); sendState(); schedulePersist();
    item.on('updated', (_event, downloadState) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.status = downloadState === 'interrupted' ? 'interrupted' : 'downloading';
      send('downloads:changed', { ...record });
    });
    item.once('done', (_event, downloadState) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.status = downloadState === 'completed' ? 'completed' : downloadState;
      record.finishedAt = new Date().toISOString();
      activeDownloads.delete(record.id);
      send('downloads:changed', { ...record }); sendState(); schedulePersist();
      toast(downloadState === 'completed' ? `Downloaded ${record.filename}` : `Download ${downloadState}: ${record.filename}`, downloadState === 'completed' ? 'success' : 'warning');
    });
  });
}

function uniqueDownloadPath(filename) {
  const parsed = path.parse(filename);
  let candidate = path.join(userFolders.downloads, filename);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(userFolders.downloads, `${parsed.name} (${counter++})${parsed.ext}`);
  }
  return candidate;
}

async function loadSavedExtensions() {
  const valid = [];
  for (const entry of state.extensions) {
    try {
      if (!entry.path || !fs.existsSync(path.join(entry.path, 'manifest.json'))) continue;
      const extension = await browserSession.extensions.loadExtension(entry.path);
      valid.push({ id: extension.id, name: extension.name || entry.name, version: extension.version || entry.version, path: entry.path });
    } catch (error) {
      addUpdateLog('extension-warning', `Could not reload extension ${entry.name || entry.path}: ${error.message}`);
    }
  }
  state.extensions = valid;
}

function getBrowserWindowSize() {
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  // Stay within the usable display area. The minimum size is clamped below
  // as well, so small laptop/tablet displays never create an off-screen window.
  return {
    width: Math.max(640, Math.min(1480, Math.floor(workArea.width || 1280))),
    height: Math.max(480, Math.min(940, Math.floor(workArea.height || 800)))
  };
}

function finishStartupLoading(reason = 'ready') {
  if (startupFlowCompleted) return;
  startupFlowCompleted = true;
  if (reason === 'timeout' || reason === 'manual-skip') {
    // If the shell renderer failed before its ready/close-overlay IPC arrived,
    // do not let a stale startup flag keep the selected webpage detached.
    chromeOverlayOpen = false;
    appendRuntimeLog(`Startup fallback (${reason}) released any stale shell overlay so the active page can render.`);
    recoverContentBoundsFromShell();
  }
  syncActiveView();
  if (startupTimeout) {
    clearTimeout(startupTimeout);
    startupTimeout = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
    send('window:loading-complete', { reason, maxWaitMs: STARTUP_LOADING_MAX_MS });
    if (chromeView && !chromeView.webContents.isDestroyed()) {
      chromeView.webContents.executeJavaScript("document.getElementById('startup-loader')?.classList.add('is-hidden')", true)
        .catch((error) => appendRuntimeLog(`Could not dismiss the in-window startup overlay directly: ${error.message}`));
    }
    send('window:maximize-state', mainWindow.isMaximized());
    sendState();
    if (reason === 'ready') {
      send('window:start-intro', { duration: 1800 });
      const promptTimer = setTimeout(() => { void promptToSetDefaultBrowser(); }, 2300);
      promptTimer.unref?.();
    }
    if (secondInstancePending) {
      secondInstancePending = false;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  }
  appendRuntimeLog(`In-window browser loading finished (${reason}). The separate always-on-top splash is disabled.`);
}

function showStartupFailure(title, message) {
  if (fatalErrorShown) return;
  fatalErrorShown = true;
  appendRuntimeLog(`${title}: ${message}`);
  if (startupTimeout) { clearTimeout(startupTimeout); startupTimeout = null; }
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
  } catch { /* window is already gone */ }

  const logFolder = userFolders?.logs || path.join(app.getPath('userData'), 'Logs');
  try {
    startupFailureWindow = new BrowserWindow({
      width: 660,
      height: 500,
      minWidth: 560,
      minHeight: 420,
      center: true,
      resizable: true,
      show: false,
      title: 'Veyro - Startup problem',
      icon: getAppIconPath(),
      backgroundColor: '#141923',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'error-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    startupFailureWindow.setMenuBarVisibility(false);
    startupFailureWindow.once('ready-to-show', () => {
      if (startupFailureWindow && !startupFailureWindow.isDestroyed()) {
        startupFailureWindow.show();
        startupFailureWindow.focus();
      }
    });
    startupFailureWindow.on('closed', () => {
      startupFailureWindow = null;
      if (!startupRestarting) app.quit();
    });
    startupFailureWindow.loadFile(path.join(__dirname, 'ui', 'error.html'), {
      query: {
        title: String(title || 'Veyro could not start'),
        message: String(message || 'An unexpected startup error occurred.'),
        logs: String(logFolder)
      }
    }).catch((error) => {
      appendRuntimeLog(`Could not load the startup error window: ${error.stack || error.message}`);
      if (startupFailureWindow && !startupFailureWindow.isDestroyed()) startupFailureWindow.show();
    });
  } catch (error) {
    appendRuntimeLog(`Could not create the startup error window: ${error.stack || error.message}`);
    appendRuntimeLog('The recovery window could not be created; closing safely after recording the error.');
    app.quit();
  }
}

function getAccountPopoverData() {
  const profile = state?.betaAccount || {};
  const rewards = rewardSnapshot();
  return {
    name: String(profile.displayName || 'Veyro Account').slice(0, 40),
    email: String(profile.email || 'Local profile not set up').slice(0, 254),
    description: String(profile.description || '').slice(0, 280),
    avatarColor: /^#[0-9a-f]{6}$/i.test(String(profile.avatarColor || '')) ? profile.avatarColor : '#7d9bc9',
    avatarDataUrl: normalizeAvatarDataUrl(profile.avatarDataUrl),
    credits: Number(rewards.credits) || 0,
    level: Number(rewards.level) || 1,
    hasProfile: !!profile.id,
    themeColors: getActiveThemeColors()
  };
}

function hideAccountPopoverSoon() {
  if (accountPopoverHideTimer) clearTimeout(accountPopoverHideTimer);
  accountPopoverHideTimer = setTimeout(() => {
    accountPopoverHideTimer = null;
    accountPopoverWantsVisible = false;
    if (accountPopoverWindow && !accountPopoverWindow.isDestroyed()) accountPopoverWindow.hide();
  }, 520);
}

function ensureAccountPopoverWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  if (accountPopoverWindow && !accountPopoverWindow.isDestroyed()) return accountPopoverWindow;

  accountPopoverReady = false;
  const popup = new BrowserWindow({
    parent: mainWindow,
    width: 322, height: 296,
    minWidth: 322, maxWidth: 322,
    minHeight: 296, maxHeight: 296,
    frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, minimizable: false, maximizable: false,
    movable: false, skipTaskbar: true, show: false, focusable: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'account-popover-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  accountPopoverWindow = popup;
  try { popup.setHasShadow(false); } catch { /* CSS uses a clipped rounded shadow instead. */ }
  popup.setMenuBarVisibility(false);
  try { popup.setAlwaysOnTop(true, 'pop-up-menu'); } catch { popup.setAlwaysOnTop(true); }
  popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  popup.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('file:')) event.preventDefault(); });
  popup.on('closed', () => {
    if (accountPopoverWindow === popup) accountPopoverWindow = null;
    accountPopoverReady = false;
    accountPopoverWantsVisible = false;
  });
  popup.loadFile(path.join(__dirname, 'ui', 'account-popover.html')).then(() => {
    if (accountPopoverWindow !== popup || popup.isDestroyed()) return;
    accountPopoverReady = true;
    popup.webContents.send('account-popover:data', getAccountPopoverData());
    if (accountPopoverWantsVisible) popup.showInactive();
  }).catch((error) => {
    appendRuntimeLog(`Could not load Veyro Account hover card: ${error.stack || error.message}`);
    if (!popup.isDestroyed()) popup.close();
  });
  return popup;
}

function positionAccountPopover(rect) {
  const x = Number(rect?.x), y = Number(rect?.y), width = Number(rect?.width), height = Number(rect?.height);
  if (![x, y, width, height].every(Number.isFinite) || width < 1 || height < 1 || !mainWindow || mainWindow.isDestroyed()) return false;
  accountPopoverAnchorRect = { x, y, width, height };
  const popupWidth = 322;
  const popupHeight = 296;
  const mainBounds = mainWindow.getBounds();
  const anchor = { x: Math.round(mainBounds.x + x + width), y: Math.round(mainBounds.y + y + height + 4) };
  const display = screen.getDisplayNearestPoint(anchor);
  const area = display.workArea;
  const popupX = Math.min(Math.max(area.x + 6, anchor.x - popupWidth), area.x + area.width - popupWidth - 6);
  let popupY = anchor.y;
  if (popupY + popupHeight > area.y + area.height - 6) popupY = mainBounds.y + y - popupHeight - 4;
  const safeY = Math.min(Math.max(area.y + 6, popupY), area.y + area.height - popupHeight - 6);
  const popup = ensureAccountPopoverWindow();
  if (!popup || popup.isDestroyed()) return false;
  popup.setBounds({ x: Math.round(popupX), y: Math.round(safeY), width: popupWidth, height: popupHeight });
  if (accountPopoverReady) {
    popup.webContents.send('account-popover:data', getAccountPopoverData());
    if (accountPopoverWantsVisible && !popup.isVisible()) popup.showInactive();
  }
  return true;
}

function showAccountPopover(rect) {
  if (!mainWindow || mainWindow.isDestroyed() || videoFullscreenTabId) return;
  if (accountPopoverHideTimer) clearTimeout(accountPopoverHideTimer);
  accountPopoverHideTimer = null;
  accountPopoverWantsVisible = true;
  positionAccountPopover(rect);
}

function hideAccountPopover() {
  hideAccountPopoverSoon();
}

function createWindow() {
  const windowSize = getBrowserWindowSize();
  mainWindow = new BaseWindow({
    width: windowSize.width,
    height: windowSize.height,
    center: true,
    minWidth: Math.min(980, windowSize.width),
    minHeight: Math.min(640, windowSize.height),
    title: APP_NAME,
    icon: getAppIconPath(),
    frame: false,
    resizable: true,
    backgroundColor: getActiveThemeColors().background,
    roundedCorners: false,
    thickFrame: true,
    autoHideMenuBar: true,
    show: false
  });
  // Explicitly set the actual Windows taskbar/window icon as well as the
  // executable/installer icon. BaseWindow's icon option alone does not always
  // replace the relaunch icon inherited from the Electron host process.
  applyNativeAppIcon();
  applyNativeTheme();

  // Preload the native account card while the browser shell starts so the
  // first hover is instant and cannot time out while its renderer is loading.
  ensureAccountPopoverWindow();
  chromeView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  // The browser chrome is the only initial view and must remain the top layer.
  mainWindow.contentView.addChildView(chromeView);
  try { chromeView.webContents.setBackgroundColor('#00000000'); } catch { /* Older Electron builds keep the document transparency. */ }
  const initialContentBounds = mainWindow.getContentBounds();
  chromeView.setBounds({ x: 0, y: 0, width: initialContentBounds.width, height: initialContentBounds.height });
  chromeView.webContents.setWindowOpenHandler(({ url }) => {
    routeWindowOpen(url, state?.activeWorkspaceId, chromeView.webContents);
    return { action: 'deny' };
  });
  chromeView.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file:')) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) createTab(url, { workspaceId: state?.activeWorkspaceId });
    else void requestExternalAppLaunch(url, chromeView.webContents);
  });
  chromeView.webContents.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
    handlePageNavigationPolicy(event, url, chromeView.webContents, isMainFrame, false);
  });
  chromeView.webContents.loadFile(path.join(__dirname, 'ui', 'index.html')).catch((error) => {
    showStartupFailure('Veyro could not load its interface', error.stack || error.message);
  });
  chromeView.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      showStartupFailure('Veyro could not load its interface', `${description} (${code})\n${url}`);
    }
  });
  chromeView.webContents.on('render-process-gone', (_event, details) => {
    if (!fatalErrorShown) showStartupFailure('Veyro interface stopped', `The browser interface process stopped unexpectedly (${details.reason}). Restart Veyro to recover.`);
  });
  chromeView.webContents.on('console-message', (_event, details) => {
    if (details.level >= 2) appendRuntimeLog(`Browser UI console error (${details.level}) at ${details.sourceId || 'unknown'}:${details.lineNumber || 0}: ${String(details.message || '').slice(0, 500)}`);
  });
  mainWindow.on('move', () => {
    if (accountPopoverWantsVisible && accountPopoverAnchorRect) positionAccountPopover(accountPopoverAnchorRect);
  });
  mainWindow.on('resize', () => {
    const bounds = mainWindow.getContentBounds();
    if (videoFullscreenTabId) {
      chromeView.setBounds({ x: 0, y: 0, width: 0, height: 0 });
      const fullTab = tabs.get(videoFullscreenTabId);
      if (fullTab) fullTab.view.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
      return;
    }
    chromeView.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
    syncActiveView();
  });
  mainWindow.on('closed', () => {
    if (accountPopoverHideTimer) clearTimeout(accountPopoverHideTimer);
    accountPopoverHideTimer = null;
    if (accountPopoverWindow && !accountPopoverWindow.isDestroyed()) accountPopoverWindow.close();
    accountPopoverWindow = null;
    accountPopoverAnchorRect = null;
    chromeView = null;
    mainWindow = null;
  });
  mainWindow.on('maximize', () => send('window:maximize-state', true));
  mainWindow.on('unmaximize', () => send('window:maximize-state', false));
  chromeView.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (maintenanceMode) { mainWindow.hide(); createMaintenanceWindow(); }
      else { mainWindow.show(); mainWindow.focus(); }
      send('window:maximize-state', mainWindow.isMaximized());
      appendRuntimeLog(maintenanceMode ? 'Browser shell initialized in hidden maintenance mode.' : 'Browser shell loaded in the actual main window; in-window loading overlay remains until UI-ready or the 10-second limit.');
    }
  });
  mainWindow.on('close', () => { for (const controller of activeSpeedTests.values()) controller.abort(new Error('Browser is closing.')); persistNow(); });
  mainWindow.on('closed', () => {
    // BaseWindow does not automatically destroy WebContentsViews when it closes.
    // Persist first, then explicitly close every owned webContents to avoid leaks.
    persistNow();
    for (const tab of tabs.values()) {
      try { if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close(); } catch { /* already closed */ }
    }
    try { if (chromeView && !chromeView.webContents.isDestroyed()) chromeView.webContents.close(); } catch { /* already closed */ }
    tabs.clear();
    activeTabId = null;
    mainWindow = null;
    chromeView = null;
  });
}

function restoreTabs() {
  const saved = state.settings.restoreSession ? state.tabs : [];
  if (Array.isArray(saved) && saved.some((entry) => entry?.internalPage === 'home')) {
    appendRuntimeLog('Migrating legacy internalPage=home session entries to the native beta://newtab page so the homepage remains visible.');
  }
  if (Array.isArray(saved) && saved.length) {
    const entries = saved.slice(0, 40);
    // Keep every real tab. Built-in Beta pages are overlays within their
    // existing tab rather than creating a dedicated internal browser tab.
    for (const entry of entries) {
      const legacyHomePanel = entry?.internalPage === 'home';
      createTab(legacyHomePanel ? INTERNAL_NEW_TAB : (entry.url || INTERNAL_NEW_TAB), {
        id: entry.id,
        title: legacyHomePanel ? 'New Tab' : entry.title,
        workspaceId: state.workspaces.some((w) => w.id === entry.workspaceId) ? entry.workspaceId : state.activeWorkspaceId,
        pinned: entry.pinned,
        failedNavigationUrl: entry.failedNavigationUrl || '',
        internalPage: legacyHomePanel ? 'home' : (entry.internalPage || null),
        returnUrl: legacyHomePanel ? INTERNAL_NEW_TAB : (entry.returnUrl || entry.url || INTERNAL_NEW_TAB),
        returnTitle: legacyHomePanel ? 'New Tab' : (entry.returnTitle || entry.title || ''),
        returnFavicon: entry.returnFavicon || '',
        internalBackStack: Array.isArray(entry.internalBackStack) ? entry.internalBackStack : [],
        internalForwardStack: Array.isArray(entry.internalForwardStack) ? entry.internalForwardStack : [],
        activate: false
      });
    }
    const target = tabs.has(state.activeTabId) ? state.activeTabId : [...tabs.keys()][0];
    activateTab(target);
  } else {
    createTab(state.settings.startPage || INTERNAL_NEW_TAB);
  }
}

function setupUpdater() {
  const configPath = path.join(__dirname, '..', 'update-config.json');
  const config = safeJsonRead(configPath, {});
  // Ask first. The user explicitly starts the background download from the in-app prompt.
  autoUpdater.autoDownload = false;
  // Never install unexpectedly just because the user closes the browser.
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = {
    info: (message) => addUpdateLog('info', String(message)),
    warn: (message) => addUpdateLog('warning', String(message)),
    error: (message) => addUpdateLog('error', String(message)),
    debug: (message) => addUpdateLog('debug', String(message))
  };
  autoUpdater.on('checking-for-update', () => addUpdateLog('checking', 'Checking for a newer Veyro version...'));
  autoUpdater.on('update-available', (info) => { addUpdateLog('available', `Version ${info.version} is available. Choose Download update to start a background download.`, { version: info.version, releaseDate: info.releaseDate }); });
  autoUpdater.on('update-not-available', (info) => addUpdateLog('current', `Veyro is up to date (${info.version || app.getVersion()}).`));
  autoUpdater.on('download-progress', (progress) => send('updates:event', { type: 'progress', percent: progress.percent, transferred: progress.transferred, total: progress.total, bytesPerSecond: progress.bytesPerSecond }));
  autoUpdater.on('update-downloaded', (info) => {
    updateDownloaded = true;
    addUpdateLog('downloaded', `Version ${info.version} is ready to install. Restart Veyro to finish.`, { version: info.version, releaseNotes: typeof info.releaseNotes === 'string' ? info.releaseNotes : '' });
    sendState();
  });
  autoUpdater.on('error', (error) => addUpdateLog('error', `Updater error: ${error.message}`));

  const owner = String(config.owner || '').trim();
  const repo = String(config.repo || '').trim();
  const configured = owner && repo && !owner.includes('YOUR_') && owner !== 'CHANGE_ME';
  if (!app.isPackaged) {
    addUpdateLog('development', 'Automatic updates are checked only in the installed app.');
    return;
  }
  if (!configured) {
    addUpdateLog('not-configured', 'Updater is ready, but the GitHub owner is not configured. Set update-config.json and package.json before publishing releases.');
    return;
  }
  updaterReady = true;
  if (config.checkOnStartup !== false && state.settings.autoCheckUpdates) {
    setTimeout(() => performUpdateCheck(false), Math.max(2500, Number(config.startupCheckDelayMs) || 5000));
  }
  const minutes = Math.max(2, Math.min(1440, Number(config.checkIntervalMinutes) || 10));
  const timer = setInterval(() => {
    if (state.settings.autoCheckUpdates) performUpdateCheck(false);
  }, minutes * 60 * 1000);
  timer.unref?.();
}

async function performUpdateCheck(userInitiated) {
  if (!app.isPackaged) {
    if (userInitiated) toast('Update checks run in the installed version, not from source mode.', 'info');
    return { ok: false, reason: 'development' };
  }
  const config = safeJsonRead(path.join(__dirname, '..', 'update-config.json'), {});
  if (!config.owner || !config.repo || String(config.owner).includes('YOUR_') || String(config.owner) === 'CHANGE_ME') {
    toast('Updater is not connected to a release repository yet.', 'warning');
    return { ok: false, reason: 'not-configured' };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    return { ok: true, version: result?.updateInfo?.version || null };
  } catch (error) {
    addUpdateLog('error', `Could not check for updates: ${error.message}`);
    return { ok: false, reason: error.message };
  }
}

// Set the stable product identity before requesting the lock so it is consistent
// between source launches and packaged releases.
app.setName(APP_NAME);
app.setAppUserModelId('com.betabrowser.desktop');

// Electron's single-instance lock prevents two launches from opening the same
// Chromium profile, session database, download records, or browser-state file.
const hasSingleInstanceLock = app.requestSingleInstanceLock({ source: 'VeyroLauncher' });
if (!hasSingleInstanceLock) {
  // The existing instance receives the second-instance event and brings its window forward.
  app.quit();
} else {
  app.on('second-instance', (_event, argv = []) => {
    const requestedUrl = extractHttpUrl(argv);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (requestedUrl) openIncomingWebUrl(requestedUrl);
      else if (startupFlowCompleted) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
      } else {
        secondInstancePending = true;
      }
    } else if (app.isReady() && state && browserSession) {
      secondInstancePending = false;
      createWindow();
      restoreTabs();
      sendState();
      if (requestedUrl) openIncomingWebUrl(requestedUrl);
    } else {
      if (requestedUrl) pendingStartupUrl = requestedUrl;
      secondInstancePending = true;
    }
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (!openIncomingWebUrl(url)) appendRuntimeLog(`Ignored unsupported incoming URL: ${String(url).slice(0, 300)}`);
  });

  process.on('uncaughtException', (error) => {
    appendRuntimeLog(`Uncaught exception: ${error.stack || error.message}`);
    if (!fatalErrorShown && app.isReady()) {
      showStartupFailure('Veyro encountered an error', error.stack || error.message);
    } else {
      app.quit();
    }
  });
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? (reason.stack || reason.message) : String(reason);
    appendRuntimeLog(`Unhandled promise rejection: ${message}`);
  });

  app.whenReady().then(async () => {
    // Show only the real browser window. Its renderer contains the loading overlay;
    // a hard 10-second fallback prevents the overlay from trapping the user.
    initializePaths();
    loadState();
    configureBrowserSession();
    registerIpc();
    await refreshRemoteMaintenance();
    maintenanceMode = state.maintenance.localEnabled === true || remoteMaintenanceState.enabled === true;
    createWindow();
    if (!maintenanceMode) {
      startupTimeout = setTimeout(() => finishStartupLoading('timeout'), STARTUP_LOADING_MAX_MS);
      startupTimeout.unref?.();
    }
    restoreTabs();
    if (pendingStartupUrl) { const incoming = pendingStartupUrl; pendingStartupUrl = null; openIncomingWebUrl(incoming); }
    setupUpdater();
    startMaintenancePolling();
    sendState();
    // Restore user extensions after the main browser is already visible. A slow or
    // broken extension must never keep the in-window loading overlay open or block the first tab.
    loadSavedExtensions().then(() => {
      persistNow();
      sendState();
    }).catch((error) => {
      appendRuntimeLog(`Extension restore did not complete: ${error.stack || error.message}`);
    });
    app.on('activate', () => {
      if (maintenanceMode) { createMaintenanceWindow(); return; }
      if (!mainWindow || mainWindow.isDestroyed()) {
        createWindow();
        restoreTabs();
        sendState();
      }
    });
  }).catch((error) => {
    console.error('[Beta] Startup failed:', error);
    showStartupFailure('Veyro could not start', error.stack || error.message);
  });
}

app.on('before-quit', () => {
  adminUnlocked = false;
  if (maintenancePollTimer) clearInterval(maintenancePollTimer);
  if (persistTimer) clearTimeout(persistTimer);
  persistNow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
