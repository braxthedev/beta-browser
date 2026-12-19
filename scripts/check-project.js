'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const errors = [];
const required = [
  'package.json', 'browser-config.json', 'scripts/sync-config-version.js', 'update-config.json', 'README.md', 'START-HERE.txt', 'LICENSE.txt',
  'CHANGELOG.md', 'UPDATING.md', 'QA-TEST-PLAN.md', 'GITHUB-REPOSITORY.txt',
  'Veyro.vbs', 'Run-Veyro.ps1', 'Developer Tools/Build-Windows.cmd', 'Developer Tools/CHECK-ENVIRONMENT.cmd', 'VEYROPUBLISH.cmd', 'scripts/publishing/publish-release.ps1',
  'tools/launcher/run-browser.ps1',
  'electron/search-engines.js','electron/maintenance-service.js','electron/maintenance-preload.js','electron/ui/maintenance.html','electron/ui/maintenance.js','cloud/maintenance-worker/worker.js','cloud/maintenance-worker/wrangler.toml','cloud/maintenance-worker/README.md','scripts/test-maintenance.js','scripts/test-loading-recovery.js','scripts/test-layering.js', 'electron/main.js', 'electron/preload.js', 'electron/account-popover-preload.js', 'electron/internal-pages.js', 'electron/session-state.js', 'electron/picture-in-picture.js',
  'electron/ui/index.html', 'electron/ui/app.js', 'electron/ui/styles.css', 'electron/ui/account-popover.html', 'electron/ui/account-popover.js', 'electron/ui/account-popover.css', 'electron/ui/newtab.html', 'electron/ui/newtab.js', 'electron/ui/newtab.css',
  'scripts/ensure-electron.js', 'scripts/verify-dependencies.js', 'scripts/test-dependency-integrity.js', 'scripts/test-external-protocols.js', 'scripts/test-internal-pages.js', 'scripts/test-current-tab.js',
  'scripts/test-pip.js', 'scripts/test-session-state.js', 'scripts/test-publisher-root.js', 'scripts/test-platform.js', 'scripts/test-website-user-agent.js', 'scripts/test-view-startup.js', 'scripts/test-setup-loader.js',
  'app-icons/veyro.ico', 'app-icons/veyro.png', 'assets/veyro.png', 'build/installer.nsh', 'scripts/windows/repair-shortcuts.ps1', 'themes/soft-midnight.veyrotheme.json',
  '.github/workflows/release.yml', 'extensions/README.md', 'mods/README.md'
];
for (const relative of required) if (!fs.existsSync(path.join(root, relative))) errors.push(`Missing required file: ${relative}`);
function read(relative) { try { return fs.readFileSync(path.join(root, relative), 'utf8'); } catch (error) { errors.push(`${relative}: ${error.message}`); return ''; } }
function json(relative) { try { return JSON.parse(read(relative)); } catch (error) { errors.push(`${relative}: ${error.message}`); return {}; } }
const pkg = json('package.json');
const update = json('update-config.json');
const browserConfig = json('browser-config.json');
if (pkg.version !== browserConfig.version) errors.push(`Package version ${pkg.version} does not match browser-config.json version ${browserConfig.version}.`);
if (browserConfig.version !== pkg.version) errors.push('browser-config.json version must match package.json version.');
if (update.version !== browserConfig.version) errors.push('update-config.json version must match browser-config.json version.');
if (!read('package.json').includes('sync-config-version.js')) errors.push('Package lifecycle must synchronize the version from browser-config.json.');
if (!read('scripts/sync-config-version.js').includes('updateConfig.version = version')) errors.push('Version sync must update update-config.json as well as package.json.')
if (browserConfig.searchProvider !== 'google') errors.push('browser-config.json must use Google as the only search provider.');
if (pkg.main !== 'electron/main.js') errors.push('package.json main must point to electron/main.js.');
if (!pkg.build?.files?.includes('app-icons/**/*')) errors.push('Packaged app icon assets must be included inside the app package.');
if (pkg.build?.win?.icon !== 'app-icons/veyro.ico' || !pkg.build?.extraResources?.some((item) => item.from === 'app-icons' && item.to === 'app-icons')) errors.push('Windows build icon and packaged runtime must use the app-icons folder.');
if (pkg.build?.nsis?.installerIcon !== 'app-icons/veyro.ico' || pkg.build?.nsis?.uninstallerIcon !== 'app-icons/veyro.ico' || pkg.build?.nsis?.installerHeaderIcon !== 'app-icons/veyro.ico') errors.push('NSIS installer, uninstaller and header must use app-icons/veyro.ico.');
if (pkg.build?.nsis?.include !== 'build/installer.nsh') errors.push('NSIS must run the post-install shortcut repair macro.');
if (!pkg.build?.extraResources?.some((item) => item.from === 'scripts/windows/repair-shortcuts.ps1' && item.to === 'repair-shortcuts.ps1')) errors.push('The installed shortcut repair helper must be available to the NSIS installer.');
if (!fs.existsSync(path.join(root, 'app-icons', 'veyro.png'))) errors.push('Packaged Veyro runtime PNG icon is missing.');
for (const icon of ['veyro','veyro-ocean','veyro-violet','veyro-aurora','veyro-sunset']) {
  if (!fs.existsSync(path.join(root, 'app-icons', `${icon}.png`)) || !fs.existsSync(path.join(root, 'app-icons', `${icon}.ico`))) errors.push(`Veyro icon variant is incomplete: ${icon}.`);
}
if (fs.existsSync(path.join(root, 'BetaBrowser.ico'))) errors.push('Do not depend on a loose root BetaBrowser.ico.');
if (!read('electron/main.js').includes("path.join(__dirname, '..', 'app-icons', filename)")) errors.push('Electron window icon must resolve from the packaged app-icons folder.');

if (pkg.devDependencies?.electron !== '45.7.0') errors.push('Electron must be pinned to 45.7.0.');
if (pkg.devDependencies?.['electron-builder'] !== '26.18.1') errors.push('electron-builder must be pinned to 26.18.1.');
if (pkg.dependencies?.['electron-updater'] !== '6.8.12') errors.push('electron-updater must be pinned to 6.8.12.');
if (pkg.engines?.node !== '>=22.12.0') errors.push('Node.js >=22.12.0 is required.');
if (pkg.build?.publish?.[0]?.owner !== update.owner || pkg.build?.publish?.[0]?.repo !== update.repo) errors.push('Updater and release publisher repositories do not match.');
if (!pkg.build?.files?.includes('electron/**/*') || !pkg.build?.files?.includes('extensions/**/*') || !pkg.build?.files?.includes('mods/**/*')) errors.push('Electron package must include browser, extensions and mods folders.');
if (!pkg.build?.files?.includes('CHANGELOG.md')) errors.push('Packaged changelog path is missing.');
if (pkg.scripts?.test?.includes('test:platform') !== true) errors.push('npm test must include test:platform.');
if (pkg.scripts?.test?.includes('test:view-startup') !== true) errors.push('npm test must include test:view-startup.');
for (const name of ['test:maintenance','test:loading-recovery','test:layering']) if (pkg.scripts?.test?.includes(name) !== true) errors.push(`npm test must include ${name}.`);
if (!pkg.scripts?.['test:dependency-integrity'] || !pkg.scripts?.['check:deps']) errors.push('Dependency integrity scripts are missing from package.json.');
const publisher = read('scripts/publishing/publish-release.ps1');
const publisherCmd = read('VEYROPUBLISH.cmd');
const rootLauncher = read('Run-Veyro.ps1');
if (!publisher.includes('$Tag = "v$Version"') || !publisher.includes('VeyroInstaller.exe') || !publisher.includes('gh auth login') || !publisher.includes('gh release download')) errors.push('VEYROPUBLISH must publish the configured version and download its installer.');
if (!publisher.includes('$PSScriptRoot') || !publisher.includes("Join-Path $Root 'package.json'") || !publisher.includes('while ($Root')) errors.push('VEYROPUBLISH helper must walk upward to locate the real project root.');
if (!publisherCmd.includes('scripts\\publishing\\publish-release.ps1')) errors.push('VEYROPUBLISH.cmd must invoke the single maintained publishing helper.');
if (!rootLauncher.includes('tools\\launcher\\run-browser.ps1')) errors.push('Original Run-Veyro.ps1 entry point must delegate to the configured-version setup launcher.');
const main = read('electron/main.js');
const preload = read('electron/preload.js');
const app = read('electron/ui/app.js');
const html = read('electron/ui/index.html');
const css = read('electron/ui/styles.css');
const launcher = read('tools/launcher/run-browser.ps1');
const build = read('Developer Tools/Build-Windows.cmd');
const dependencyVerifier = read('scripts/verify-dependencies.js');
const dependencyTest = read('scripts/test-dependency-integrity.js');
if (!main.includes('getContentBounds()')) errors.push('Main window layout must use content bounds.');
if (!main.includes('maintenance:disable-local') || !main.includes('maintenance:disable-global') || !main.includes('admin:maintenance-local') || !main.includes('admin:maintenance-global')) errors.push('Local and global maintenance IPC controls are incomplete.');
if (/isBetaTab|BetaTab|beta-tab-router/.test(main + app)) errors.push('The old BetaTab feature must be completely removed.');
if (!read('electron/search-engines.js').includes('https://www.google.com/search?q={query}')) errors.push('BetaGo must currently use Google as its search backend.');
if (!main.includes('loadTabContents(tab)') || !main.includes('setBackgroundThrottling(true)')) errors.push('Tabs must lazy-load and inactive tabs must be throttled for better performance.');
if (!html.includes('id="page-placeholder" class="page-placeholder hidden"')) errors.push('Opaque webpage placeholder must be hidden so the native page view stays visible.');
if (!main.includes('STARTUP_LOADING_MAX_MS = 10000') || !main.includes("finishStartupLoading('timeout')")) errors.push('In-window startup loading must have a 10-second hard limit.');
if (main.includes('function createStartupSplash') || main.includes('startupSplash')) errors.push('A separate startup splash window must not be used.');
if (!html.includes('id="startup-loader"') || !css.includes('.startup-loader.is-hidden')) errors.push('The browser window must contain its own dismissible startup loading overlay.');
if (!main.includes("enter-html-full-screen") || !main.includes("leave-html-full-screen")) errors.push('Native video fullscreen events are missing.');
if (!main.includes('framesInSubtree')) errors.push('Video control injection must cover child frames.');
if (!main.includes('account:save-local-profile') || !preload.includes('saveLocalProfile')) errors.push('Local Veyro Account IPC/preload wiring is incomplete.');
if (!main.includes('account:popover-open') || !main.includes('account-popover.html') || !preload.includes('showAccountPopover')) errors.push('Native Veyro Account hover overlay is incomplete.');
if (!main.includes('ensureAccountPopoverWindow();') || !main.includes('parent: mainWindow')) errors.push('Veyro Account hover card must be preloaded as a child window above browser content.');
if (!main.includes('avatarDataUrl') || !main.includes('description')) errors.push('Editable Veyro Account avatar and description persistence are missing.');
if (!app.includes('beta-profile-picture') || !app.includes('beta-profile-description')) errors.push('Profile picture upload and description editor are missing.');
if (!main.includes("CONFIG_NUMBER('creatorPublishingFee', 100, 0, 100000)")) errors.push('Creator publishing fee must be configurable with a 100 C default.');
if (!html.includes('id="beta-account-button"') || !fs.existsSync(path.join(root, 'electron/ui/account-popover.html')) || !read('electron/ui/account-popover.html').includes('id="account-credits"') || !read('electron/ui/account-popover.html').includes('id="account-level"')) errors.push('Veyro Account toolbar and native hover summary are incomplete.');
if (!css.includes('.profile-avatar-editor') || !css.includes('.profile-avatar img')) errors.push('Profile picture styling is missing.');
if (!app.includes("openPanel('profile')")) errors.push('Veyro Account profile navigation is missing.');
if (!main.includes("searchEngine: 'google'") || app.includes('BetaGo search URL template') || app.includes('Search provider')) errors.push('Search must be Google-only with no provider selector.');
if (!read('electron/search-engines.js').includes('function makeSearchUrl') || !read('electron/search-engines.js').includes('https://www.google.com/search?q=')) errors.push('Google-only search routing is missing.');
if (!main.includes('home:choose-background') || !preload.includes('chooseHomeBackground') || !read('electron/ui/newtab.html').includes('home-background-video')) errors.push('Custom local image/video homepage backgrounds are incomplete.');
if (!launcher.includes('verify-dependencies.js') || !launcher.includes('node_modules') || !launcher.includes('cache clean --force')) errors.push('Launcher must validate and automatically repair incomplete npm dependencies.');
if (!dependencyVerifier.includes("projectRequire('semver')") || !dependencyVerifier.includes("semver.compare('1.0.0', '1.0.1')")) errors.push('Dependency verifier must execute a semver integrity check.');
if (!dependencyTest.includes('functions/cmp') || !dependencyTest.includes('runtimeHealthy')) errors.push('Dependency regression test must reproduce and repair a missing semver helper.');
if (!launcher.includes("..\\..") || !launcher.includes('app-icons\\veyro.ico')) errors.push('Launcher paths were not updated for the packaged app icon folder.');
if (!launcher.includes('$form.TopMost = $true') || !launcher.includes('$form.ControlBox = $false') || !launcher.includes('$form.MinimizeBox = $false') || !launcher.includes('$script:loaderTimer.Interval = 30000')) errors.push('The setup loader must stay visible and non-dismissible until the 30-second restart/close controls appear.');
if (!/function createWindow\(\)[\s\S]{0,2600}contentView\.addChildView\(chromeView\)/.test(main) || !/function syncActiveView\(\)[\s\S]*?parent\.addChildView\(tab\.view\);[\s\S]{0,120}tab\.view\.setBounds\(lastContentBounds\)/.test(main)) errors.push('The browser shell must be attached first and the active webpage appended above it within the central page area.');
if (!/if \(reason === 'timeout' \|\| reason === 'manual-skip'\) \{[\s\S]{0,220}chromeOverlayOpen = false;/.test(main)) errors.push('Startup timeout must release stale shell overlays so the homepage cannot remain hidden.');
if (!main.includes('chromeOverlayOpen') || !main.includes("ipcMain.on('ui:overlay-modal'")) errors.push('Modal browser UI must be able to temporarily detach the native page view.');
if (!main.includes("ipcMain.on('page:forward-input'") || !main.includes('sendInputEvent(input)') || !preload.includes('forwardPageInput')) errors.push('Pointer and wheel input must be forwarded through the transparent browser chrome to the webpage below.');
if (!read('electron/ui/styles.css').includes('#web-content { flex: 1; min-width: 0; min-height: 0; position: relative; background: transparent;')) errors.push('The browser chrome web-content region must be transparent to reveal the native webpage beneath it.');
if (!build.includes('npm test') || !build.includes('npm run dist:win')) errors.push('Root Windows build script must run validation before building.');
for (const relative of ['electron/main.js','electron/preload.js','electron/maintenance-service.js','electron/maintenance-preload.js','electron/account-popover-preload.js','electron/ui/account-popover.js','electron/ui/maintenance.js','electron/internal-pages.js','electron/picture-in-picture.js','electron/session-state.js','electron/ui/app.js','electron/ui/newtab.js','electron/ui/external-app.js','electron/ui/error.js','scripts/check-project.js','scripts/test-publisher-root.js','scripts/test-pip.js','scripts/test-platform.js','scripts/test-current-tab.js','scripts/test-website-user-agent.js','scripts/test-view-startup.js','scripts/verify-dependencies.js','scripts/test-dependency-integrity.js','scripts/test-search-home.js','scripts/test-setup-loader.js','scripts/test-maintenance.js','scripts/test-loading-recovery.js','scripts/test-layering.js','cloud/maintenance-worker/worker.js','electron/search-engines.js']) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, relative)], { encoding: 'utf8' });
  if (result.status !== 0) errors.push(`${relative} syntax check failed: ${result.stderr || result.stdout}`);
}
const themeFolder = path.join(root, 'themes');
const themeIds = new Set();
for (const file of fs.readdirSync(themeFolder).filter((name) => name.endsWith('.veyrotheme.json'))) {
  const theme = json(path.join('themes', file));
  if (!theme.id || !theme.colors?.accent || !theme.colors?.background) errors.push(`${file}: theme id/colors missing.`);
  if (themeIds.has(theme.id)) errors.push(`${file}: duplicate theme id.`);
  themeIds.add(theme.id);
}
if (errors.length) {
  console.error('\nVeyro project check failed:\n');
  for (const error of errors) console.error(` - ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Veyro ${pkg.version} project checks passed.`);
  console.log(`Validated ${required.length} required files, organized root layout, package configuration, ${themeIds.size} themes, account/creator wiring, video controls, Veyro Search, home backgrounds and JavaScript syntax.`);
  console.log('Static checks do not replace a real Windows GUI, media playback, installer build or hosted account service test.');
}
