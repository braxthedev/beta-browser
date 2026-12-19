# Veyro 0.9.0

Veyro is a Windows desktop browser built with Electron and Chromium. This source project includes the complete browser, settings, built-in icon family, update workflow and one-click publisher.

## What's fixed in 0.9.0
- Renamed the old project entry-point files to `Veyro.vbs`, `Run-Veyro.ps1` and `VEYROPUBLISH.cmd`.
- Synchronized `browser-config.json`, `package.json` and `update-config.json` from one canonical version.
- Added five built-in Veyro application icons that can be changed in Settings. The selected icon is applied to the browser window, Windows taskbar identity and desktop/Start Menu shortcuts.
- Installer reuses and updates an existing `Veyro.lnk`, migrates an existing legacy desktop link when possible, and creates a shortcut if none exists.
- The publisher removes only the previous exact-name `VeyroInstaller.exe` and its blockmap from Downloads before downloading a replacement. If Setup is launched and exits successfully, those temporary files are cleaned up.
- NSIS performs the normal in-place upgrade/uninstall cleanup for previous application files. Unrelated files and installers are never swept.

## Build and publish
1. Extract the complete `Veyro-0.9.0` folder.
2. Double-click `VEYROPUBLISH.cmd`.
3. Sign in to GitHub as `braxthedev` if prompted.
4. The publisher synchronizes versions, runs `npm test`, pushes a normal history-preserving source update, preserves existing tags/releases, dispatches the Windows build, verifies `VeyroInstaller.exe`, its blockmap and `latest.yml`, and downloads the installer.

Repository: https://github.com/braxthedev/beta-browser. This repository slug is intentionally retained so existing installed Veyro builds can continue receiving updates. The Windows AppUserModelId and browser storage partition are also retained for upgrade/profile continuity; these are internal compatibility identifiers, not visible product branding.

## Updating
Installed builds check for updates on startup and every 10 minutes. They show an in-app prompt; downloading starts only after the user accepts. Updates are installed over the existing installation when the user restarts.

## Important
The ZIP contains source code, not a compiled Windows installer. Publishing and NSIS installation require Windows. Automated source tests cannot replace testing the actual installer on a Windows machine.
