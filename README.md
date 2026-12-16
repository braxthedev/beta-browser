# Beta Browser 0.8.3

Beta Browser 0.8.3 adds **Beta Explore**, a first-run guided introduction with 22 steps, progress tracking, highlighted navigation, and Back / Next / Skip / Finish controls. The tour can be replayed from the Settings welcome card. Settings and appearance remain editable at any time; the tour does not change preferences automatically.

Run `npm test` to execute the regression suite, including `test:beta-explore`.

# Beta Browser 0.8.2

## What changed in 0.8.2

- Your selected Home background now carries into Beta Shop, Creator, Appearance and other internal panels.
- Preset atmospheres, solid colors, gradients, local images and local videos use a shared background layer with matching ambient styling and translucent panel cards.
- External websites remain unaffected; the wallpaper appears behind Beta Browser internal pages only.


Beta Browser is a Windows desktop browser built on Electron/Chromium. It includes a compact rounded interface, workspaces, saved sessions, bookmarks, history, downloads, rewards, offline mini-games, a local customization library, creator package workflow, a network speed test, website video Picture-in-Picture, external app links and GitHub-based automatic updates.

## Get a normal Windows installer

This source archive is configured for the GitHub repository `braxthedev/beta-browser`.

1. Extract the complete `BetaBrowser` folder.
2. Double-click **`BETAPUBLISH.cmd`**.
3. The helper installs Git and GitHub CLI if missing (using Windows Package Manager), then opens GitHub sign-in. Approve access as `braxthedev` in the browser.
4. The helper uploads this source folder, pushes tag `v0.8.2`, waits for GitHub Actions to build the Windows x64 installer, downloads it into your Downloads folder, and offers to start Setup.
5. After setup completes, launch **Beta Browser** from the desktop or Start menu.

No local Node.js installation is needed for this publishing flow or for people who install the resulting `.exe`. Node.js 24.23.0 is installed only on GitHub's temporary Windows build machine. The source-mode developer launcher still uses Node.js; everyday users should install the generated Setup application instead.

**Privacy:** the configured GitHub repository is public. The helper publishes the files in this folder to `https://github.com/braxthedev/beta-browser`. Review the project before publishing. Do not put passwords, tokens, private keys or personal files inside this folder.

## One-click publishing details

The helper uses official Git and GitHub CLI, authenticates without storing a token in project files, pushes the `main` branch and release tag, watches the GitHub Actions workflow, then downloads `BetaBrowserInstaller.exe`. The repository workflow uses GitHub's built-in `GITHUB_TOKEN` to create the release and upload the installer plus `latest.yml` metadata.

If the helper reports an error, it keeps the terminal open and prints the relevant GitHub Actions link. You can also visit:
- Repository: https://github.com/braxthedev/beta-browser
- Build status: https://github.com/braxthedev/beta-browser/actions
- Releases: https://github.com/braxthedev/beta-browser/releases

## Browser features

### Video Picture-in-Picture
- Hover over a supported video on a website. A small **Pop out** button appears over the video. Click it to open the native Picture-in-Picture player.
- You can also right-click a video and choose **Pop video out (Picture in Picture)**.
- Some sites disable PiP, use protected video, or place their player in an isolated embedded frame. Those cases may not expose a video element to Beta Browser.

### Open installed desktop apps
- Beta Browser can handle supported external app links such as Roblox Player, Steam, Discord, Spotify, Teams, Zoom, Slack, VS Code, WhatsApp and Telegram.
- On first use, a Beta Browser permission window asks whether to open the app. You can remember the website/protocol pair.
- Windows must already have the target app installed and its protocol registered. Beta Browser does not install or repair other apps.

### Tab strip and commands
- Mouse wheel over the tab strip scrolls horizontally (or vertically when tabs are placed on a side).
- Hover near the tab strip to reveal arrow controls.
- Hold **Right Shift** for two seconds to open the command bar. Type `/help` for the command list.

### Internal pages and extensions
- Built-in destinations have individual `beta://` routes, e.g. `beta://settings`, `beta://shop`, `beta://creator`, `beta://extensions` and `beta://updates`.
- Beta Extensions can load compatible unpacked Chromium extensions. Electron implements only a subset of Chrome extension APIs; some extensions, background services, action popups and Chrome Web Store features may not work.

## Automatic updates

Automatic updates work in the installed Windows Setup build, not in the source folder launched with `BetaBrowser.vbs`.

1. The developer increments the version in `package.json`, updates `CHANGELOG.md`, commits the changes and pushes a new `vX.Y.Z` tag.
2. GitHub Actions builds the Windows NSIS installer and publishes it with `latest.yml` metadata to the GitHub Release.
3. Installed browsers check on startup and every six hours by default.
4. When a newer version is available, the updater downloads it and shows progress in Update Center.
5. The user restarts to install, or quits while auto-install-on-quit is enabled.

The `update-config.json` owner/repository and `package.json` publish owner/repository are already set to `braxthedev/beta-browser`. New releases must use increasing semantic versions; never reuse an already published version tag.

## Developer options

- `Developer Tools/Build-Windows.cmd` builds locally on Windows (requires Node.js 24.23.0+ and npm).
- `Developer Tools/CHECK-ENVIRONMENT.cmd` checks the source environment.
- `QA-TEST-PLAN.md` contains the Windows QA handoff checklist.
- `UPDATING.md` documents the update release process.

## Data and privacy

Browser data, local themes, customization inventory and external-app approvals are stored in the user's local Beta Browser profile. Browser pages and speed tests require internet. Settings and bundled offline tools remain available offline.


## Beta Search and homepage (retained from 0.8.0)

- BetaGo and the address bar use Google Search only, matching the original 1.5.5 search behavior. There is no provider switcher or third-party search backend in this build.
- Beta Home is rendered directly in the browser shell and includes Google search, saved bookmarks, recently visited sites, Credits/Level and customizable preset, solid-colour, gradient, local image and video backgrounds. Imported wallpapers are copied into the browser profile.
- Beta Account has a local profile, avatar, description, Credits/Level summary and a native hover card above webpage content.
- Video hover controls, Picture-in-Picture and fullscreen controls are integrated with child-frame detection.
- The native webpage view is appended above the browser shell only inside the measured central `#web-content` rectangle. Shell panels and modal popups temporarily detach the page view; the account card is a separate native popup and video controls are rendered in the webpage itself.
- First-run setup stays visible for 30 seconds before Restart/Close controls appear.


## Maintenance controls (retained from 0.8.0)

Admin Dashboard now supports maintenance on this PC. Optional worldwide maintenance is available by deploying `cloud/maintenance-worker` and setting `maintenanceStatusUrl` and `maintenanceAdminUrl` in `update-config.json`. See `cloud/maintenance-worker/README.md`.

The startup overlay has Skip and Retry controls after four seconds and a ten-second hard fallback.


## Google Search and application icon (0.8.0)

BetaGo, the address bar and the new-tab homepage use Google Search only, matching the original 1.5.5 implementation. The homepage falls back to direct Google navigation if its isolated IPC bridge is unavailable.

`BetaBrowser.ico` in the project root is the single canonical Christmas app icon used by the installer, app window, launcher, desktop shortcut, folder icon and in-browser brand marks.


## Editable browser defaults

Edit `browser-config.json` to change the app version (the launcher/build/publisher synchronizes `package.json` automatically), app name, Google-only search setting, starting credits for new profiles, Beta Account welcome credits, starting XP, Creator publishing fee, default theme, session restore and update-check defaults. Existing profile balances are intentionally preserved.

The 0.8.0 homepage recovery renders `beta://newtab` directly inside the browser shell in `#web-content`; Home no longer depends on a separate local-file renderer or its preload bridge to appear. On Home, the native page view is detached so it cannot cover the shell. Searching from Home calls the same current-tab navigation action as the address bar, which resolves to Google. Normal websites continue to use their isolated native Chromium page views, appended above the transparent shell only inside the measured central viewport. Startup timeout recovery also clears stale overlay state so a failed shell initialization cannot leave the selected page permanently detached.

### Global account and shop status

See [GLOBAL-SERVICES-STATUS.md](GLOBAL-SERVICES-STATUS.md) before expecting accounts, credits, purchases or creator listings to sync between computers. The current Beta Account and marketplace storage are local; a hosted authenticated service is required for truly global data.
