## 0.9.0 — Veyro identity, selectable Windows icons and clean install
- Renamed the project entry-point files and publishing launcher to Veyro names.
- Synchronized browser, package and updater version manifests to 0.9.0.
- Kept the existing update repository, Windows app identity and browser storage partition stable so existing installations can upgrade without losing their profile.
- Installer now reuses an existing Veyro desktop shortcut, migrates a legacy shortcut where possible, or creates one when missing.
- Five built-in Veyro ICO variants are available; changing the app icon refreshes the window, taskbar and existing desktop/Start Menu shortcuts.
- Cleanup is scoped: NSIS replaces old install files, and the publisher removes only the exact old Veyro installer and blockmap from Downloads.

# Changelog

## 0.9.0 — Complete Veyro Icon & Desktop Shortcut Fix
- Replaced stale BetaBrowser/Beta tile artwork references across internal pages, new tab, error, maintenance, account and external-app surfaces with the Veyro icon family.
- Updated browser-facing brand labels from Beta Browser/Beta Command to Veyro.
- Windows executable, installer, uninstaller and installer header continue to use the canonical Veyro multi-size ICO.
- Installer now creates a Veyro desktop shortcut even when none existed before; the post-install repair helper also creates the shortcut if missing and refreshes its target/icon.
- Kept the existing application identity and GitHub release repository to preserve upgrade continuity.


## 0.8.9 — Veyro Marketplace & Creator Hub
- Expanded Shop discovery with additional marketplace category filters.
- Added a Roblox Marketplace-inspired item details popup with creator, description, pricing and add/export actions.
- Added PC image upload for creator themes (PNG, JPEG and WebP; 1.2 MB limit) and persists the image in the theme package.
- Added a more explicit Developer Hub label and creator-focused publishing copy.
- Kept the marketplace honest about its current local-only storage: global accounts, shared live listings and synced purchases still require a deployed hosted backend.


## 0.8.8 — Veyro rebrand
- Renamed the desktop app and installer to Veyro while retaining the existing app identity for upgrades.
- Added a new Veyro icon family and made icon switching available in Appearance settings.
- Added four built-in home atmospheres; imported PC wallpapers continue to be copied into the user profile and persist across restarts and updates.
- Simplified the local profile editor by removing the optional biography field and reducing profile clutter.

# Veyro Changelog

## 0.8.5
- Fixed GitHub release updater publishing: the workflow generates `latest.yml` from the built installer and uploads it with the installer blockmap required by electron-updater.
- Added an in-app update prompt when a new version is found; downloads continue in the background and the user can restart to install without visiting the website.
- The update prompt can be dismissed with Later and reappears when the update is downloaded.
- Replaced the separate fox drawing with Bit as the actual Veyro B app icon in Veyro Explore.
- Preserved the existing Veyro features and profile data behavior.

# Veyro 0.8.4

## New
- Introduced Bit, an original hand-drawn fox mascot for Veyro Explore.
- Added short, contextual dialogue from Bit for all 22 onboarding steps.
- Added a compact speech-bubble layout that adapts to smaller windows.
- Added reduced-motion support for the mascot animation.

## Notes
- The mascot is drawn as a local SVG asset embedded in the browser UI; it requires no remote images or network access.
- Veyro Explore remains skippable and can be replayed from Settings.

# Veyro 0.8.3

## New
- Added Veyro Explore first-run onboarding with 22 guided steps, progress, highlighted navigation targets, Back, Next, Skip and Finish controls.
- Added a Settings entry point to replay Veyro Explore at any time.
- Added a clearer welcome/help card to Settings.
- Improved onboarding dialog motion, contrast and responsive layout.

## Notes
- Veyro Explore is a guided introduction and does not change settings automatically.
- The first-run completion flag is stored in the local browser profile.

# Veyro 0.8.2

- Extended the selected homepage background mode (preset, solid, gradient, local image or local video) to internal browser panels, including Beta Shop, Creator and customization/settings pages.
- Added a shared wallpaper layer with the same atmospheric styling, ambient lighting and translucent surfaces used by Beta Home.
- Kept the wallpaper behind panel content with a readability scrim; external website pages are not covered by the browser wallpaper.
- Preserved the 0.8.1 packaged app icons, profile features and publishing configuration.

# Changelog

## 0.9.0 — Complete Veyro Icon & Desktop Shortcut Fix
- Replaced stale BetaBrowser/Beta tile artwork references across internal pages, new tab, error, maintenance, account and external-app surfaces with the Veyro icon family.
- Updated browser-facing brand labels from Beta Browser/Beta Command to Veyro.
- Windows executable, installer, uninstaller and installer header continue to use the canonical Veyro multi-size ICO.
- Installer now creates a Veyro desktop shortcut even when none existed before; the post-install repair helper also creates the shortcut if missing and refreshes its target/icon.
- Kept the existing application identity and GitHub release repository to preserve upgrade continuity.


# Changelog

## 0.9.0 — Complete Veyro Icon & Desktop Shortcut Fix
- Replaced stale BetaBrowser/Beta tile artwork references across internal pages, new tab, error, maintenance, account and external-app surfaces with the Veyro icon family.
- Updated browser-facing brand labels from Beta Browser/Beta Command to Veyro.
- Windows executable, installer, uninstaller and installer header continue to use the canonical Veyro multi-size ICO.
- Installer now creates a Veyro desktop shortcut even when none existed before; the post-install repair helper also creates the shortcut if missing and refreshes its target/icon.
- Kept the existing application identity and GitHub release repository to preserve upgrade continuity.


## 0.8.1 - Account icon customization and profile image rendering
- Added five built-in application icon choices in Settings for users with a local Veyro Account profile and a valid email address entered. No email code is sent; the UI describes this accurately as an email being added, not externally verified.
- Bundled the alternate ICO files into the installed application and apply the selected icon to the browser window and Windows taskbar relaunch identity. The installer executable and existing shortcuts keep their installation-time icon.
- Profile and Creator panels now render the saved local profile picture instead of always showing an initial.
- Kept local account and creator data clearly identified as device-local; public cross-device profiles and remotely hosted images still require an online Veyro Account service.

## 0.8.0 - Windows installation and icon repair
- Use the canonical BetaBrowser.ico for the app executable, NSIS installer, installer header, and uninstaller.
- Repair existing Desktop, Start Menu, and matching pinned taskbar shortcuts after installation so stale icon locations are replaced.
- Keep the installed app's taskbar identity stable and consistent.


## 0.8.0 - Publisher recovery
- Removed the one-time RESET prompt and repository-wide destructive reset path.
- Publishing preserves existing branch history and tags; it never force-pushes or deletes tags.
- Duplicate GitHub Release entries for the exact version being published are removed by release ID before the build, so release assets are not confused by duplicate tag entries. Other versions and releases are left untouched.
- Fixed GitHub Actions polling to use the GitHub REST API and follow the workflow run for the exact release tag.

# Veyro 0.8.0

## Major quality-of-life and publishing recovery update
- Fixed publishing to an existing GitHub repository: the publisher now fetches the remote `main` branch and safely merges its history, including repositories initialized separately on GitHub. It never force-pushes or deletes remote history.
- Publishing now stops with a clear explanation if a merge has conflicts, and aborts the incomplete merge instead of leaving the local checkout half-merged.
- Release tags are verified against the exact commit. An existing tag pointing to older code is no longer mistaken for a successful current release.
- GitHub Actions polling now waits for the workflow run triggered by the exact release tag instead of accidentally selecting an unrelated recent run.
- Version metadata now has one source of truth in `browser-config.json`; package metadata and visible labels are synchronized to 0.8.0.
- Retains the recent YouTube/Shorts Picture-in-Picture and Roblox external-app launch improvements.

## Startup, theme and identity polish
- Removed the framed/glassy startup card; startup now stays inside the actual browser window with a flat theme-matched surface.
- Kept the animated BetaBrowser.ico intro: it fades in, expands into the Veyro wordmark, then docks into the real top-left titlebar brand.
- Disabled Windows 11 rounded native window corners for a cleaner squared browser silhouette while preserving resize support.
- Explicitly set the BaseWindow icon and Windows taskbar relaunch icon from the single root `BetaBrowser.ico`; the PowerShell startup window is now borderless and displays that exact ICO instead of a generic B tile.
- Applied the selected theme color to the native window background so exposed browser surfaces match the chrome.
- The Veyro Account hover popup now consumes the active theme colors and uses a CSS-rounded shadow with transparent padding instead of a square native shadow.
- Added a Home `Customize` shortcut that opens Appearance settings, including the existing local image/video wallpaper pickers.
- Preserved the existing publisher, GitHub updater, Google search, profile, Creator Store, video controls and maintenance features.

# Changelog

## 0.9.0 — Complete Veyro Icon & Desktop Shortcut Fix
- Replaced stale BetaBrowser/Beta tile artwork references across internal pages, new tab, error, maintenance, account and external-app surfaces with the Veyro icon family.
- Updated browser-facing brand labels from Beta Browser/Beta Command to Veyro.
- Windows executable, installer, uninstaller and installer header continue to use the canonical Veyro multi-size ICO.
- Installer now creates a Veyro desktop shortcut even when none existed before; the post-install repair helper also creates the shortcut if missing and refreshes its target/icon.
- Kept the existing application identity and GitHub release repository to preserve upgrade continuity.


## 0.8.0 – Homepage, Google Search and Brand Motion Repair

- Restored Beta Home as a real native Chromium tab using the original 1.5.5 new-tab document and isolated preload bridge.
- Active Home tabs are no longer detached from the central page view; only browser panels and modal overlays detach the native page.
- Google search works from the homepage and address bar in the selected tab, with state restored if a search navigation fails.
- Removed the duplicate shell-native Home surface so it cannot cover or compete with the real new-tab renderer.
- Replaced placeholder B tiles in browser branding, startup, update, command, error and maintenance views with the single root `BetaBrowser.ico` asset.
- Added a startup brand animation: the canonical icon appears, the “Veyro” wordmark expands to its right, then the combined lockup docks into the top-left titlebar brand.
- Flattened homepage styling: removed extra white outlines and excessive rounded corners, and added staggered entrance animations and subtle ambient motion.
- Added homepage visibility and Google-search regression tests.
- Fixed a Google-search race in both the address bar and homepage: the active tab is now marked with its Google destination before search rewards refresh other open Home tabs, preventing the current tab from being reloaded to the homepage during search.
- Successfully loaded Home tabs reassert their native central viewport when no modal overlay is open.
- Added a hard intro-animation failsafe so the moving icon/wordmark always releases the startup overlay and docks into the top-left titlebar, even if an animation callback is interrupted.
- The PNG build-resource icon is now generated from the same root `BetaBrowser.ico`, avoiding mismatched app artwork.



## 0.8.0 — Homepage and Google Search visibility hotfix
- Restored the stable 1.5.5 native view order: the browser shell is attached first and the active Chromium tab is appended above it only within the measured central `#web-content` area. The shell is no longer re-added above the page during every view sync.
- Browser panels and modal shell overlays detach the page temporarily and reattach it on close, preserving menus and popups without hiding the homepage or search view.
- Startup timeout/manual skip now clears stale overlay state. A shell initialization error can no longer leave the active page detached indefinitely.
- Failed Beta Home URL resolution retries the bundled `newtab.html` with a minimal Google Search configuration.
- Fixed `newtab-preload.js` so `currentUrl` is defined before checking the bundled new-tab URL, and added explicit homepage load/error diagnostics.
- Google-only search behavior is retained for BetaGo, the address bar and homepage.

## 0.8.0 — Homepage and Google Search visibility hotfix
- Fixed the blank homepage/search regression: the native webpage view is now inserted after the full-window browser shell, making it the top native view only inside the measured central `#web-content` rectangle. The tab strip, toolbar and sidebar remain outside that rectangle and stay visible.
- Rebuilds the native view stack deterministically on tab switches and resizes, keeping only the active page view attached.
- Browser-shell modals (startup, update welcome, confirmations and command palette) temporarily detach the page view so their cards remain visible above webpages. The Veyro Account hover card remains a separate native popup; video controls remain part of the page DOM.
- Fixed `newtab-preload.js` referencing `currentUrl` before declaring it. The Beta New Tab bridge is now exposed only to the bundled `newtab.html`; Google search falls back to direct Google navigation if the bridge is unavailable.
- Added explicit Beta Home load and renderer-error logging to the application log for easier diagnosis.

## 0.8.0
- Restored the original Google search behavior from the 1.5.5 browser; address bar and homepage now always search with Google. Provider switching and custom provider templates are removed.
- Unified every browser brand mark, including the homepage and top-left title bar, around the root `BetaBrowser.ico`.
- Added `browser-config.json` for version, starting credits, Veyro Account welcome credits, starting XP, Creator publishing fee, default theme, and update defaults. New profiles use the configured starting values; existing profile balances are preserved.
- Fixed `BETAPUBLISH.cmd` UTF-8 BOM so Command Prompt recognizes `@echo off`.
- Fixed publishing after an interrupted `git init`: the publisher now safely lists remotes, adds `origin` when absent, updates it when present, and verifies the URL.
- Retained the existing GitHub Actions release workflow, updater, maintenance controls, video controls, session restore, Creator Store, account/profile, and single-folder project layout.

# Veyro Changelog

## 0.8.2

- Restored the search-provider behavior from the 1.5.5 baseline: Google, Bing, DuckDuckGo, Ecosia and Startpage, with Brave Search retained as an additional option.
- BetaGo continues to use Google by default; the provider selected in Settings is shared by the address bar and homepage search.
- Fixed homepage search fallback: if the isolated IPC bridge is unavailable or rejects navigation, the page falls back to the selected provider instead of silently doing nothing.
- Exposed only narrow new-tab IPC methods from the tab preload; main-process handlers continue validating the sender URL before acting.
- Unified app, taskbar, installer, desktop shortcut, folder and in-browser brand marks around the single root `BetaBrowser.ico` Christmas icon.
- Updated the GitHub publisher and build metadata to 0.8.2 without changing the folder organization.

## Earlier releases


Release date: December 11, 2026

## Homepage recovery, publishing and Christmas identity
- Fixed legacy session migration: tabs saved by the retired `internalPage: home` panel are now converted to the real `beta://newtab` document. This prevents the browser from marking Home as an empty panel, detaching its Chromium view and showing a blank black homepage. The migrated tab is also saved in canonical form so the issue does not return on the next restart.
- Removed `home` from the internal panel-title map. Home is a normal new-tab page; Settings, Rewards, Shop, Creator and other tools remain in the selected tab as their own panels.
- Fixed `BETAPUBLISH.cmd`: its PowerShell helper now walks upward from `scripts/publishing` until it finds the actual project `package.json`. The previous fixed-depth calculation stopped at the `scripts` directory, which caused the exact “missing package.json” error.
- Added a clear project-root check in `BETAPUBLISH.cmd`, and the PowerShell publisher prints the resolved project root before checking required files.
- Added a Christmas Veyro app icon with the white B, Santa hat, evergreen background and gold snowflakes. Updated Windows installer icon, launcher icon, desktop shortcut icon and PNG app asset.
- Kept the entire 0.8.0 feature set: Veyro Search/BetaGo (Google default), alternative search providers, customizable image/video home backgrounds, Veyro Account and profile editor, Creator Store and 100 C fee, video hover/PiP/fullscreen, layered page/chrome/popups, 10-second startup overlay, local/global maintenance controls, saved sessions, updater and publisher workflow.

## Verification
- Added regression coverage for legacy Home session migration and publisher root discovery.
- Source syntax, automated regression tests and archive integrity are checked in this package.
- Real Windows GUI rendering, desktop shortcut icon appearance, the installer build and GitHub publishing still require interactive Windows testing.

---

## Historical release: Veyro 0.7.8

Release line: 0.7.8

## Features merged from 0.7.8
- Added BetaGo backed by Google by default, plus selectable Google, Bing, DuckDuckGo, Brave Search, Ecosia and Startpage providers. Address-bar searches and the Veyro Search homepage use the same saved provider.
- Added a custom BetaGo HTTPS search URL template with `{query}` validation; earlier Brave starter templates migrate to Google while user-defined templates are preserved.
- Added customizable new-tab backgrounds: presets, solid colours, gradients and local image/video files copied into the user profile.
- Added local Veyro Account profile, profile picture, description, Credits/Level hover card and Profile navigation.
- Added creator publishing validation and the 100 C publishing fee, with local creator marketplace data.
- Added a visible central webpage viewport beneath browser chrome, with a transparent page area and pointer/wheel forwarding so menus and popovers stay above website content.
- Added improved video hover controls, PiP and native fullscreen integration.
- Added the 30-second non-dismissible setup window with Restart/Close controls after timeout, plus dependency-tree repair.
- Removed the separate BetaTab concept: built-in pages now render in the currently selected normal tab. Restored tabs are lazy-loaded, background tabs are throttled, homepage refreshes avoid unloaded/loading pages, and video scanning is debounced to reduce startup and background work.
- Preserved the original project layout, GitHub updater configuration, release workflow and one-click publishing files.

## Verification note
Automated source tests are included. A real Windows GUI session, media playback, GitHub publication and installer execution still require Windows testing.

---

# Veyro 0.7.8

Release date: December 11, 2026

## Release and delivery improvements
- Preconfigured the updater for the official project repository: `braxthedev/beta-browser`.
- Preconfigured Electron Builder's GitHub publisher to the same repository.
- Added a one-click Windows publish helper. It installs Git and GitHub CLI with Windows Package Manager when missing, opens GitHub device/browser sign-in, pushes this project, tags `v0.7.8`, waits for the Windows GitHub Actions build, downloads the generated installer, and offers to launch it.
- Updated the GitHub Actions release pipeline to use pinned dependencies, explicit tests, the bundled Electron runtime check, and a Windows x64 NSIS build.
- The regular installed browser does not need Node.js. Node.js is used only by the remote GitHub build runner and optional local developer workflow.

## Retained browser features
- Built-in `beta://` pages for Home, Settings, Market, Creator, Extensions and Tools render in the currently selected browser tab.
- Per-tab browser navigation state and session persistence.
- Video Picture-in-Picture pop-out overlay and video context-menu action.
- External app link permission window for supported installed Windows applications.
- Scrollable tab strip with wheel and arrow controls.
- Quick command bar (hold Right Shift for two seconds; `/help` shows commands).
- Theme, media background, shop inventory, offline mini-games and update center.

## Important notes
- This archive contains source plus a one-click publishing helper, not a prebuilt Windows `.exe`. The GitHub Actions workflow creates the installer after the publisher helper is run and GitHub authentication is approved.
- The repository is public; publishing sends the source files in this folder to `https://github.com/braxthedev/beta-browser`.
- The installer is not code-signed. Windows SmartScreen may show an unverified-publisher warning.
- Website rendering, Roblox launching, native PiP, installation and in-app updating still require interactive Windows QA.


## 0.8.0 — Homepage recovery, update welcome and visual refresh

### Browser shell and homepage
- Fixed the blank Beta Home/Search view by loading `newtab.html` directly in the selected tab's isolated native `WebContentsView`, using the same proven rendering path as ordinary websites. This restores the dedicated new-tab preload bridge and guarantees the homepage paints as a real tab rather than an iframe overlay.
- Kept every page, including Beta Home, inside the central content rectangle only. The native webpage view is placed above the browser shell within that rectangle; the tab strip, address controls and sidebar remain outside it. Modal shell popups temporarily detach the page view so they can be shown clearly.
- Search submission, rewards, speed-test shortcuts and saved-site links operate from the current selected tab through the constrained new-tab preload; no auxiliary BetaTab or separate homepage window is created.
- Homepage preference changes refresh the active Beta Home tab only; background/restored tabs remain lazy until activated, avoiding unnecessary startup work.
- Added a polished, animated one-time UPDATE COMPLETE dialog whenever an existing profile detects a changed app version. It shows previous/current version, writes the update to Update Log, and closes with Continue; the acknowledgement is persisted so it does not repeat on every launch.
- Added additional animation and polish across the application: staged homepage content entry, ambient background motion, animated search focus/glow, interactive shortcut cards, toolbar/tab/sidebar hover transitions, animated built-in panels/cards/toasts, a redesigned update welcome card and reduced-motion support.

### Features retained from the original 0.8.0 build
- Redesigned the in-window startup screen with an animated branded card, recovery controls after four seconds, and a hard ten-second renderer-side fallback.
- Added Skip loading and Retry startup actions with bounded main-process recovery.
- Added per-PC maintenance controls in Admin Dashboard. Local maintenance preserves the browser profile and can be disabled from the maintenance screen with the admin access code.
- Added optional worldwide maintenance service using a deployable Cloudflare Worker and KV. Admin changes require a separately configured HTTPS endpoint and a token that is not stored by the browser.
- Added a maintenance screen, local recovery flow, remote status polling, local admin unlock and a global admin-token field on the maintenance gate. Remote status fails open when the optional service is unreachable.
- Kept the account hover card above browser content and webpage/video overlays inside the central page area beneath interactive browser popups.
- Retained BetaGo backed by Google by default, selectable Google/Bing/DuckDuckGo/Brave/Ecosia/Startpage providers, HTTPS custom search templates and migration from the old Brave starter template to Google while preserving user custom templates.
- Retained customizable homepage backgrounds: presets, solid colours, gradients and local image/video files copied into the user profile.
- Retained Veyro Account profile, profile picture, description, Credits/Level hover card and Profile navigation.
- Retained Creator Store, local creator listings, validation and the 100 C publishing fee.
- Retained video hover controls, Picture-in-Picture, native fullscreen integration, YouTube/HTML5 support and context-menu fallback.
- Retained persistent tabs and sessions, lazy restored-tab loading, background throttling, no separate BetaTab concept, dependency repair, GitHub updater configuration, GitHub Actions release workflow and BETAPUBLISH.

### Verification and limitations
- Automated regression tests cover homepage iframe routing, current-tab search/navigation, version-change welcome, startup recovery, maintenance, sessions, view layering and existing browser features.
- A real Windows GUI session, YouTube/video playback, installer execution and hosted worldwide maintenance still require interactive Windows testing/deployment.


### Publisher fix — exact-tag release verification

- Verify the release through GitHub's canonical `releases/tags/{tag}` endpoint rather than relying on the paginated releases collection.
- This avoids a false publishing failure when the workflow has uploaded the installer but the release list has not propagated yet.
- Existing source, tags, releases and Git history remain untouched.

## 0.8.6
- Update installs no longer create a desktop shortcut when the user has removed it; an existing Veyro desktop shortcut is updated in place.
- Veyro Explore is now a compact Bit chat in the lower-right corner instead of a full-screen modal. It no longer blurs or blocks the browser page, and moves aside when it overlaps the highlighted control.


## 0.8.7 — Opt-in background updates
- Checks for updates on startup and every 10 minutes.
- Shows an in-app Download update prompt before any update data is downloaded.
- Downloads accepted updates in the background while browsing continues.
- Restart to update silently replaces the existing installation; closing the app does not unexpectedly install an update.
- Release workflow publishes and verifies the installer, blockmap and latest.yml metadata.
