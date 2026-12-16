# Beta Browser 0.8.5 - QA handoff

**Build under test:** 0.8.5  
**Repository:** https://github.com/braxthedev/beta-browser  
**QA owner:** Kuffietto (manual Windows validation)

## Automated checks completed in the authoring environment
- Project structure, JSON config, version/repository consistency and renderer/IPC wiring.
- JavaScript syntax validation.
- 18 internal route tests and 15 application integration assertions.
- 15 external app protocol tests (recognition and unsafe scheme rejection).
- 10 Picture-in-Picture source/integration assertions plus hover/click simulation.
- ZIP integrity validation.

These are code-level checks. They do not prove that the browser launches or that native Windows features work on a physical PC.

## Kuffietto's Windows checklist

### Publishing and install
- [ ] Run `BETAPUBLISH.cmd` on a clean Windows 10/11 machine.
- [ ] Confirm Git/GitHub CLI setup and browser-based sign-in complete.
- [ ] Confirm source is pushed to `braxthedev/beta-browser` and tag `v0.8.5` appears.
- [ ] Confirm GitHub Actions Windows build succeeds.
- [ ] Confirm `BetaBrowserInstaller.exe` downloads.
- [ ] Install the app without Node.js installed.
- [ ] Launch from Start menu and desktop shortcut; test close/reopen and reboot.
- [ ] Check whether SmartScreen displays an unverified publisher warning (expected while unsigned).

### Browser tabs and navigation
- [ ] Open multiple websites, then Settings, Market, Creator, Extensions and Downloads.
- [ ] Verify each internal page has its own beta:// URL, title and icon.
- [ ] Switch back to the original website tab; confirm URL, icon, page and scroll state are retained.
- [ ] Test Back/Forward across internal pages and websites.
- [ ] Close/reopen browser and verify saved sessions restore correctly.
- [ ] Open many tabs; test wheel scrolling, left/right arrows, drag ordering and active-tab visibility.

### Video and external apps
- [ ] Hover a supported video and click Pop out.
- [ ] Switch tabs and other apps while PiP is open; verify video remains visible and playback continues.
- [ ] Test right-click Pop video out fallback.
- [ ] Test Roblox Player and Roblox Studio launch links; approve/cancel/remember behavior.
- [ ] Test unsupported/unsafe protocols remain blocked.

### Settings and content
- [ ] Test button colors, themes, custom image/video backgrounds and reset controls.
- [ ] Confirm imported customization files are inventoried and persist after restart.
- [ ] Test shop purchase/apply and Creator export/import.
- [ ] Test offline hub games without internet and confirm XP limits.
- [ ] Test the speed test while connected and verify it fails gracefully offline.
- [ ] Test Right Shift hold for two seconds and `/help` commands.

### Updater
- [ ] Install 0.8.5 from the Setup `.exe` (not source mode).
- [ ] Confirm legacy internalPage=home sessions migrate to beta://newtab and BETAPUBLISH resolves the project root from scripts/publishing.
- [ ] Verify Update Center detects, downloads and announces 0.8.5.
- [ ] Restart and confirm version 0.8.5 is installed and user data remains.

## Bug report format
Provide: Windows version, exact steps, expected result, actual result, screenshot/video if possible, and newest logs from `%LOCALAPPDATA%\Beta Browser\Logs`.

## 0.8.0 feature verification
- [ ] Select each search provider and verify address bar and home page use the same choice.
- [ ] Save a custom BetaGo HTTPS search template containing `{query}`.
- [ ] Set solid, gradient, image and video new-tab backgrounds.
- [ ] Verify wallpapers persist after restart and update.
- [ ] Edit account avatar and description; verify hover card and profile page.
- [ ] Verify webpage content is below browser chrome and popovers remain clickable.
- [ ] Test video PiP and fullscreen on YouTube and standard HTML5 video.
- [ ] Verify setup controls appear after 30 seconds.


## 0.8.5 automatic update verification
- [ ] Confirm the GitHub release includes `BetaBrowserInstaller.exe`, `BetaBrowserInstaller.exe.blockmap`, and `latest.yml`.
- [ ] Install the previous packaged version 0.8.1 and launch it while 0.8.5 is the latest stable release.
- [ ] Confirm the old build downloads the update automatically; its old UI may not show the new update prompt.
- [ ] Install 0.8.5, then publish a higher test version and confirm the in-app prompt appears, download progress updates, and Restart & install applies it without opening a website.
- [ ] Confirm tabs, bookmarks, settings and profile data remain after updating.
